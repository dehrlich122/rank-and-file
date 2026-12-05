"""Search a level for a route, without ever showing it (M3.1, moved into the engine in M4.3).

The search plays the real engine: a World and the level's piece, called the way player code calls it, so what it
finds is what the game does. It tries the plain calls of the level's piece: a pawn's moving, turning, waiting,
capturing and bridging; a knight's jumps, waiting and picking up a key (the world opens a door once its key is
carried); and for both, saying a phrase the level knows (a gate's passphrase, or one an objective asks for). It can't
read runes, use `look()`, count or loop, so it can't judge *programs*; it says whether a route exists and how many
lines the plain calls need.

It reports counts and words only. A route is kept in the search for the scripts that write reference solutions
(`scripts/solve.py`), never put into anything the UI receives.

The level editor (M4.3) runs it in short slices (`Search.step`), so one request never nears the worker's 3 s
watchdog, and a big board (many gems, an enemy) can be cancelled by not asking again.

Code clocks (`line`, `new_line`) depend on how the code is written, not just on the route, so levels with
clockwork obstacles are beyond it. So are examiner levels (M5.2): there the player's program only defines a function
and the examiner calls it, so a route of plain calls says nothing; the whole level is declined, once.
"""

import time
from heapq import heappop, heappush
from itertools import count

from .exceptions import GameError, Lost
from .levels import Case, Level
from .pieces import PIECES
from .runner import unmet_objectives
from .world import KNIGHT_JUMPS, World

MAX_STATES = 200_000  # positions kept per board before it gives up
WORK_FACTOR = 8  # queue pushes allowed per position of `max_states`: a cap on work, not only on distinct positions
RUN_SECONDS = 60.0  # how long `run()` works when it is given no slice of its own, before it gives up
CALLS = ("move", "jump", "turn_left", "turn_right", "wait", "pick_up", "capture_left", "capture_right", "bridge")  # the plain calls, for whichever the piece has
ALWAYS = ("move", "jump")  # these are tried whether or not the level lists them; if it does lock one, the engine refuses each call
TURNS = ("turn_left", "turn_right")

ROUTE, NO_ROUTE, GAVE_UP, CLOCKS, EXAMINER = "route", "no_route", "gave_up", "clocks", "examiner"


class RouteSearch:
    """The cheapest route on one board: fewest lines of plain calls, then fewest turns.

    Consecutive steps share one line (`pawn.move(3)`): a step right after a step is free, anything else costs a
    line. Among the shortest programs it takes one with the fewest turns. A turn spends a tick just like `wait()`,
    so without that the search would sometimes pass time by spinning on the spot (QA-026).
    """

    def __init__(self, level: Level, max_states: int = MAX_STATES, max_work: int | None = None):
        self.level = level
        self.max_states = max_states
        self.max_work = WORK_FACTOR * max_states if max_work is None else max_work  # pushes before it gives up
        self.work = 0  # entries pushed so far
        self.status: str | None = None  # None while searching; then ROUTE, NO_ROUTE, GAVE_UP, CLOCKS or EXAMINER
        self.actions: list[tuple] = []  # the route, when there is one
        self.lines = 0  # lines of code it takes
        # The frontier, dropped once there is an answer, so a finished board holds no memory. An entry is
        # (cost, tie-break, key, world, route, heard); `route` is a link (the link it came from, the action taken),
        # so an entry never holds a copy of its route and the route is rebuilt by walking the links.
        self._queue: list[tuple] = []
        self._best: dict[tuple, tuple[int, int]] = {}  # the cheapest (lines, turns) that reach each state
        self._reached = 0  # positions reached, kept once the frontier is dropped
        if level.examine:
            self._finish(EXAMINER)
            return
        start = World(level)
        if start.code_clocked:
            self._finish(CLOCKS)
            return
        self._actions = _actions(level)
        first = _key(start, "", frozenset())
        self._order = count()  # breaks ties between equal costs, so worlds are never compared
        self._queue.append(((0, 0), next(self._order), first, start, None, frozenset()))
        self._best[first] = (0, 0)

    @property
    def positions(self) -> int:
        """How many positions it has reached so far."""
        return self._reached if self.status is not None else min(len(self._best), self.max_states)

    def _finish(self, status: str) -> bool:
        """Settle on an answer, keeping its counts and dropping the frontier."""
        self.status = status
        self._reached = min(len(self._best), self.max_states)
        self._queue, self._best = [], {}
        return True

    def run(self, seconds: float | None = None) -> bool:
        """Search for up to `seconds`, then say whether it has an answer. With no `seconds` it works to the end, or
        gives up after `RUN_SECONDS`. True once it has an answer."""
        if self.status is not None:
            return True
        sliced = seconds is not None
        deadline = time.perf_counter() + (seconds if sliced else RUN_SECONDS)
        level, queue, best = self.level, self._queue, self._best
        wanted = set(level.objectives.say)
        while queue:
            if time.perf_counter() > deadline:
                return False if sliced else self._finish(GAVE_UP)
            (lines, turns), _, key, world, route, heard = heappop(queue)
            if best[key] < (lines, turns):
                continue  # reached more cheaply since
            if not level.nothing_to_do and not unmet_objectives(level, world, "".join(f"{phrase}\n" for phrase in heard)):
                self.actions, self.lines = _unlink(route), lines
                return self._finish(ROUTE)
            moved = route is not None and route[1][0] == "move"
            for action in self._actions:
                after = _try(level, world, action)
                if after is None:
                    continue
                spoken = heard | {action[1]} if action[0] == "say" and action[1] in wanted else heard
                free = action[0] == "move" and moved
                next_cost = (lines + (0 if free else 1), turns + (action[0] in TURNS))
                next_key = _key(after, action[0], spoken)
                if next_key in best and best[next_key] <= next_cost:
                    continue
                best[next_key] = next_cost
                self.work += 1
                if len(best) > self.max_states or self.work > self.max_work:
                    return self._finish(GAVE_UP)
                heappush(queue, (next_cost, next(self._order), next_key, after, (route, action), spoken))
        return self._finish(NO_ROUTE)


def _unlink(route: tuple | None) -> list[tuple]:
    """The actions of a route, first to last, from the links it was built as."""
    actions = []
    while route is not None:
        route, action = route
        actions.append(action)
    actions.reverse()
    return actions


class Search:
    """Every case of a level in turn (each place a hidden goal could be, or each board), in slices."""

    def __init__(self, level: Level, max_states: int = MAX_STATES):
        # An examiner level is declined whole: one case, not one per call or board.
        self.cases: list[Case] = [Case("level", "on this level", level)] if level.examine else level.cases()
        self._piece = level.piece
        self._unit = "place" if level.goal_spots else "board"  # what a case is, for the words around the answer
        self._searches = [RouteSearch(case.level, max_states) for case in self.cases]
        self._current = 0

    @property
    def done(self) -> bool:
        return self._current >= len(self._searches)

    def step(self, seconds: float) -> dict:
        """Work for about `seconds`, then say how far it got. Counts and words only: never the route."""
        deadline = time.perf_counter() + seconds
        while not self.done and self._searches[self._current].run(max(0.0, deadline - time.perf_counter())):
            self._current += 1
            if time.perf_counter() > deadline:
                break
        shown = min(self._current, len(self._searches) - 1)
        return {
            "done": self.done,
            "case": shown + 1,
            "cases": len(self.cases),
            "unit": self._unit,
            "piece": self._piece,
            "positions": self._searches[shown].positions,
            "results": [self._result(i) for i in range(self._current)],
        }

    def _result(self, index: int) -> dict:
        case, search = self.cases[index], self._searches[index]
        return {"label": case.label, "where": case.where, "status": search.status, "lines": search.lines if search.status == ROUTE else None, "positions": search.positions}


def _actions(level: Level) -> list[tuple]:
    """Everything the piece can try on this level: its plain calls (a jump once for each way it can go), and saying
    each phrase the level knows."""
    piece = PIECES[level.piece]
    names = [name for name in CALLS if name in piece.ABILITIES and (name in level.api or name in ALWAYS)]
    plain: list[tuple] = []
    for name in names:
        plain += [(name, *offset) for offset in KNIGHT_JUMPS] if name == "jump" else [(name,)]
    phrases = set(level.board.gates.values()) | set(level.objectives.say)
    return plain + [("say", phrase) for phrase in sorted(phrases)]


def _try(level: Level, world: World, action: tuple) -> World | None:
    """The world after one action, played as player code would, or None if it fails or loses."""
    after = world.copy()
    try:
        if action[0] == "say":
            after.hear(action[1])
        else:
            getattr(PIECES[level.piece](after, level.api), action[0])(*action[1:])
    except (GameError, Lost):
        return None
    return after


def _key(world: World, last: str, heard: frozenset) -> tuple:
    """Everything that decides what can happen next (and whether a step is free).

    `heard` is which of the objective's phrases have been said. Nothing else of what was said belongs here: a say
    that opens no gate and adds no wanted phrase must land on a position already reached, or the search would never
    end (what a wrong phrase leaves behind only changes the words of a later error, never what can happen).

    What a piece carries is in `collected` (a key's stone goes there as its name goes into the satchel), and a piece
    that lands has no facing that changes what can happen (the jump only draws it), so it is left out."""
    timers = tuple(world.ticks["action"] % timer.every for timer in world.board.timers.values())
    foes = tuple((foe.pos, foe.index, foe.heading, foe.gone, foe.captured) for foe in world.foes)
    return (world.pos, None if world.jumps else world.facing, frozenset(world.opened), frozenset(world.crossed), frozenset(world.collected), frozenset(world.bridged), foes, timers, heard, last == "move")
