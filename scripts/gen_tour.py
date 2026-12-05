"""Write the Knight tier's mastery set, "The Knight's Tour", blind (M5.4: docs/M5/M5.4.md, "The set").

    .venv/Scripts/python scripts/gen_tour.py                        # every challenge below
    .venv/Scripts/python scripts/gen_tour.py knights-tour-01        # just one
    .venv/Scripts/python scripts/gen_tour.py probe [knights-tour-01] # only lay the boards and count

A challenge is a level with a set, a difficulty and the chapters it draws on, and no chapter or lesson (as in
gen_mastery.py, the Pawn tier's set). These are the knight's: each board is stepping stones in a field of pits,
laid by a seeded search, and it is written as Chapters 7 and 8 are (gen_spellbook.py and gen_satchel.py, whose
stones, code helpers and writers it borrows): the reference is built from the board's own jumps around fixed
lines; fixed lines, hints 1 to 3 and the notes are stored in ROT13 and checked word by word against the repo's
vocabulary; only counts and outcomes are printed. The designer is also the game's learner (CLAUDE.md: no
spoilers).

No challenge has `look`: it was never in a lesson, and a challenge practises, it never teaches. So what differs
between boards reaches the code as a rune, an argument, a guard's question or the satchel.
"""

import random
from itertools import islice, permutations, product

from gen_mastery import list_set
from gen_satchel import FLOOR, PICK, PIT, ROUNDS, TRIES, Pos, alone, back, framed, keys_of, on
from gen_spellbook import (
    COUNTED,
    FOR,
    JUMP,
    RUNES,
    SIDE,
    board,
    fits,
    indented,
    jumping,
    laid,
    routes,
    snake,
    tight,
    writers,
)
from levelgen import main, said

from rankfile.world import KNIGHT_JUMPS

SET = {
    "set": "knights-tour",
    "title": "The Knight's Tour",
    "tier": "knight",
    "summary": "Puzzles that mix the Knight tier's chapters with the Pawn tier's. No lessons; the Codex has everything.",
}

# -- 1: a ladder whose way up is written at its foot ------------------------------------------------------

WORDS = {1: "right", -1: "left"}  # what a rune calls each side of a ladder
WRITTEN = {  # challenge 1's fixed lines
    "loop": "sbe jbeq va xavtug.ernq().fcyvg():",
    "left": 'vs jbeq == "yrsg":',
    "other": "ryfr:",
    "letters": "sbe jbeq va xavtug.ernq():",
    "early": "jbeqf = xavtug.ernq().fcyvg()",
    "each": "sbe jbeq va jbeqf:",
}


def written(spec: dict, rng: random.Random) -> dict | None:
    """One jump sideways onto a rune stone, the same on every board, then a ladder: every jump two up and one
    step left or right. The rune holds the way up, a word for each jump. Four boards: each ladder goes both
    ways, no two are as tall, and none starts as another does all the way."""
    lengths = rng.sample(spec["lengths"], len(spec["lengths"]))
    for _ in range(TRIES):
        first = rng.choice([jump for jump in KNIGHT_JUMPS if abs(jump[0]) == 2])
        lists = [[rng.choice((1, -1)) for _ in range(length)] for length in lengths]
        paths = [laid([first, *[(side, 2) for side in sides]]) for sides in lists]
        differ = all(len(set(sides)) == 2 for sides in lists) and not any(a[: len(b)] == b for a, b in permutations(lists, 2))
        if differ and all(snake(path) and fits(path, (SIDE, SIDE)) for path in paths):
            break
    else:
        return None
    boards = []
    for path, sides in zip(paths, lists, strict=True):
        squares, size = tight(path)
        boards.append({"map": board(squares, size, {squares[1]: "R"}), "legend": {"R": {"tile": "rune", "text": " ".join(WORDS[side] for side in sides)}}})
    line = {key: said(value) for key, value in WRITTEN.items()}
    choice = [line["left"], *indented([JUMP(-1, 2)]), line["other"], *indented([JUMP(1, 2)])]
    return {
        "level": {"map": boards[0]["map"], "legend": {**PIT, **boards[0]["legend"]}, "variants": boards[1:]},
        "reference": [JUMP(*first), line["loop"], *indented(choice)],
        "wrong": {
            "typed": [JUMP(*first), *jumping([(side, 2) for side in lists[0]])],
            "letters": [JUMP(*first), line["letters"], *indented(choice)],
            "early": [line["early"], JUMP(*first), line["each"], *indented(choice)],
        },
        "shape": f"4 ladders of {lengths} jumps",
        "fills": {},
        "lengths": [length + 1 for length in lengths],
    }


# -- 2: a trail out to a key, and back ------------------------------------------------------------------

KEY = "brass"
RETURN = {  # challenge 2's fixed lines
    "head": "qrs bhg_naq_onpx(ebhgr):",
    "out": "sbe qk, ql va ebhgr:",
    "step": "xavtug.whzc(qk, ql)",
    "down": "sbe v va enatr(yra(ebhgr) - 1, -1, -1):",
    "pair": "qk, ql = ebhgr[v]",
    "undo": "xavtug.whzc(-qk, -ql)",
}


def trail(rng: random.Random, length: int, gate: list[Pos], size: tuple[int, int]) -> tuple[list[Pos], list[Pos]] | None:
    """A winding trail of `length` jumps from the origin, with the door and the goal (`gate`) beside its start:
    its jumps, and every stone (the trail's, then the door's and the goal's). Nothing joins two stones but the
    trail and the two jumps through the door, and the way out undone in the order it was made leaves the stones."""
    plan = [f"j{at}" for at in range(length)]
    for chosen, squares in islice(routes(rng, plan, size), 4000):
        jumps, stones = [chosen[name] for name in plan], [*squares, *gate]
        links = [*zip(squares, squares[1:], strict=False), (squares[0], gate[0]), (gate[0], gate[1])]
        strays = any(on(squares[-1], square) not in stones for square in laid([back(jump) for jump in jumps]))
        if len(set(jumps)) >= 3 and strays and alone(stones, links) and fits(stones, size):
            return jumps, stones
    return None


def out_and_back(spec: dict, rng: random.Random) -> dict | None:
    """The examiner calls with the way out, a list of jumps as pairs, on four trails of different lengths. A key
    lies on the trail's last stone; its door is one jump from the start, the same jump on every board, and the
    goal one jump beyond it. The way back is nobody's to hand over."""
    lengths = rng.sample(spec["lengths"], len(spec["lengths"]))
    for _ in range(TRIES):
        door, last = rng.choice(KNIGHT_JUMPS), rng.choice(KNIGHT_JUMPS)
        trails = [trail(rng, length, laid([door, last])[1:], spec["size"]) for length in lengths]
        if all(trails):
            break
    else:
        return None
    boards, calls = [], []
    for n, (jumps, stones) in enumerate(trails, start=1):
        stones, size = tight(stones)
        boards.append(board(stones, size, {stones[-3]: RUNES[0], stones[-2]: "D"}))
        calls.append({"args": [[list(jump) for jump in jumps]], "board": n})
    line = {key: said(value) for key, value in RETURN.items()}
    out, end = [line["out"], *indented([line["step"]])], jumping([door, last])
    undone = [line["down"], *indented([line["pair"], line["undo"]])]
    first = trails[0][0]

    def spell(*body: str) -> list[str]:
        return [line["head"], *indented(list(body))]

    return {
        "level": {
            "map": boards[0],
            "variants": boards[1:],
            "legend": {**PIT, **keys_of([KEY]), "D": {"tile": "door", "key": KEY}},
            "examine": {"function": "out_and_back", "calls": calls},
        },
        # counted with the key and the door as plain stones: two jumps, through the door (`trail` keeps every other way shut)
        "open": {"map": boards[0], "variants": boards[1:], "legend": {**PIT, RUNES[0]: FLOOR, "D": FLOOR}},
        "reference": spell(*out, PICK, *undone, *end),
        "wrong": {
            "oneway": spell(*out, PICK, *end),
            "sameorder": spell(*out, PICK, line["out"], *indented([line["undo"]]), *end),
            "nokey": spell(*out, *undone, *end),
            "typed": spell(*jumping(first), PICK, *jumping([back(jump) for jump in reversed(first)]), *end),
        },
        "shape": f"4 trails of {lengths} jumps",
        "fills": {},
        "lengths": [2] * len(lengths),
    }


# -- 3: a stair of flights, and a guard who asks for the count ---------------------------------------------

IN_ALL = "Halt! How many strides did you make in all? Answer with the number."
TOP = "The top."
STAIR = {  # challenge 3's fixed lines
    "head": "qrs syvtug():",
    "count": "fgevqrf = vag(xavtug.ernq().fcyvg()[1])",
    "back": "erghea fgevqrf",
    "zero": "gbgny = 0",
    "while": 'juvyr xavtug.ernq().fgnegfjvgu("Pyvzo"):',
    "add": "gbgny += syvtug()",
    "say": "cevag(gbgny)",
    "call": "syvtug()",
    "one": "gbgny += 1",
    "raw": "fgevqrf = xavtug.ernq().fcyvg()[1]",
    "leak": "gbgny += fgevqrf",
    "typed": "cevag({})",
}


def flight_text(strides: int) -> str:
    """What the rune at a flight's foot says. (The reference's test is this sentence's first word.)"""
    return f"Climb {strides} stride{'s' if strides > 1 else ''}."


def stair(spec: dict, rng: random.Random) -> dict | None:
    """One jump onto the first flight's foot, then flights of one stride (two jumps) over and over, each foot a
    rune that says how many strides its flight takes; the next foot is where a flight ends. The last stone has
    a rune that says it is the top. One jump off it, not one of the stride's, is a landing beside a guard's
    gate: three jumps go round onto the gate, and the goal is one jump beyond. Four boards: the flights, their
    strides and what they come to all differ.

    The landing is there because the gate can't stand beside the top: a stair long enough to count runs along
    a diagonal (nothing else fits the board), and each of the four squares beside a diagonal stair's top is a
    jump from one of the two feet below it."""
    while True:  # the flights first: no two boards come to the same, and no board's flights are all alike
        flights = [[rng.randint(1, 3) for _ in range(count)] for count in rng.sample(spec["flights"], len(spec["flights"]))]
        totals = [sum(counts) for counts in flights]
        if len(set(totals)) == len(totals) and max(totals) <= spec["most"] and all(len(set(counts)) > 1 for counts in flights):
            break
    for _ in range(TRIES):
        first, a, b, off, last = (rng.choice(KNIGHT_JUMPS) for _ in range(5))
        around = rng.choice(ROUNDS)
        paths = [laid([first, *[a, b] * total, off, *around, last]) for total in totals]
        climbs = a[1] + b[1] > 0  # up the board: the runes say "Climb"
        if climbs and off not in (a, b) and all(snake(path) and fits(path, (SIDE, SIDE)) for path in paths):
            break
    else:
        return None
    boards, opened = [], []
    for counts, path in zip(flights, paths, strict=True):
        squares, size = tight(path)
        feet = {squares[1 + 2 * sum(counts[:at])]: RUNES[at] for at in range(len(counts))}
        runes = {RUNES[at]: {"tile": "rune", "text": flight_text(strides)} for at, strides in enumerate(counts)} | {"T": {"tile": "rune", "text": TOP}}
        drawn = board(squares, size, {**feet, squares[-6]: "T", squares[-2]: "X"})
        boards.append({"map": drawn, "legend": {**runes, "X": {"tile": "gate", "question": IN_ALL, "passphrase": str(sum(counts))}}})
        opened.append({"map": drawn, "legend": {**runes, "X": FLOOR}})
    line = {key: said(value) for key, value in STAIR.items()}
    stride, landing, home = jumping([a, b]), JUMP(*off), jumping([*around, last])

    def flight(count: str, *after: str) -> list[str]:
        return [line["head"], *indented([line[count], COUNTED, *indented(stride), *after])]

    def program(function: list[str], *each: str) -> list[str]:
        return [*function, line["zero"], JUMP(*first), line["while"], *indented(list(each)), landing, line["say"], *home]

    typed = [code for strides in flights[0] for code in (FOR.format("i", strides), *indented(stride))]
    return {
        "level": {"map": boards[0]["map"], "legend": {**PIT, **boards[0]["legend"]}, "variants": boards[1:]},
        "open": {"map": opened[0]["map"], "legend": {**PIT, **opened[0]["legend"]}, "variants": opened[1:]},
        "reference": program(flight("count", line["back"]), line["add"]),
        "wrong": {
            "typed": [JUMP(*first), *typed, landing, line["typed"].format(totals[0]), *home],
            "flights": program(flight("count", line["back"]), line["call"], line["one"]),
            "text": program(flight("raw", line["back"]), line["add"]),
            "leak": program(flight("count", line["leak"]), line["call"]),
        },
        "shape": f"4 stairs of {[len(counts) for counts in flights]} flights, {totals} strides in all",
        "fills": {},
        "lengths": [len(path) - 1 for path in paths],
    }


# -- 4: stones with a name and a number, and the names wanted in the numbers' order -------------------------

KNIGHTS = ["Bors", "Kay", "Gawain", "Percival", "Lancelot", "Galahad", "Tristan", "Bedivere", "Gareth", "Ector", "Lamorak", "Pellinore", "Yvain", "Lionel", "Dinadan", "Gaheris"]
CALL = {  # challenge 4's fixed lines
    "head": "qrs ebyy_pnyy(fgbarf, tbny):",
    "empty": "ebyy = []",
    "loop": "sbe k, l va fgbarf:",
    "here": "urer_k, urer_l = xavtug.cbfvgvba",
    "step": "xavtug.whzc(k - urer_k, l - urer_l)",
    "words": "jbeqf = xavtug.ernq().fcyvg()",
    "keep": "ebyy.nccraq((vag(jbeqf[1]), jbeqf[0]))",
    "home": "k, l = tbny",
    "names": "anzrf = []",
    "each": "sbe ahzore, anzr va fbegrq(ebyy):",
    "add": "anzrf.nccraq(anzr)",
    "back": "erghea anzrf",
    "asread": "sbe ahzore, anzr va ebyy:",
    "text": "ebyy.nccraq((jbeqf[1], jbeqf[0]))",
    "named": "ebyy.nccraq((jbeqf[0], vag(jbeqf[1])))",
    "eachnamed": "sbe anzr, ahzore va fbegrq(ebyy):",
    "typed": "erghea {}",
}


def by_number(names: list[str], numbers: list) -> list[str]:
    return [name for _, name in sorted(zip(numbers, names, strict=True))]


def mustered(rng: random.Random, count: int) -> tuple[list[str], list[int]]:
    """`count` names and their numbers, in the order the stones are met. No lazier order gives the answer: as
    they were read, by name, or by the numbers left as text."""
    while True:
        names, numbers = rng.sample(KNIGHTS, count), rng.sample(range(2, 40), count)
        if by_number(names, numbers) not in (names, sorted(names), by_number(names, [str(number) for number in numbers])):
            return names, numbers


def roll_call(spec: dict, rng: random.Random) -> dict | None:
    """The examiner calls with the places of a winding path's rune stones, in the path's order, and the place of
    the goal, one jump past the last of them (a square is a rune or the goal, never both, and every call has to
    end on the goal). Each rune holds a name and a number; the names are wanted back, lowest number first. Four
    boards: the path, how many stones, the names and the numbers all differ."""
    boards, calls, lengths = [], [], rng.sample(spec["lengths"], len(spec["lengths"]))
    for n, count in enumerate(lengths, start=1):
        plan = [f"j{at}" for at in range(count + 1)]
        found = next((squares for chosen, squares in routes(rng, plan, spec["size"]) if len(set(chosen.values())) >= 3), None)
        if found is None:
            return None
        squares, size = tight(found)
        stones, (names, numbers) = squares[1:-1], mustered(rng, count)
        runes = {RUNES[at]: {"tile": "rune", "text": f"{name} {number}"} for at, (name, number) in enumerate(zip(names, numbers, strict=True))}
        boards.append({"map": board(squares, size, {stone: RUNES[at] for at, stone in enumerate(stones)}), "legend": runes})
        calls.append({"args": [[list(stone) for stone in stones], {"tuple": list(squares[-1])}], "board": n, "returns": by_number(names, numbers)})
    line = {key: said(value) for key, value in CALL.items()}
    go = [line["here"], line["step"]]

    def spell(keep: str = "keep", each: str = "each", answer: str = "") -> list[str]:
        walk = [line["loop"], *indented([*go, line["words"], line[keep]]), line["home"], *go]
        hand = [answer] if answer else [line["names"], line[each], *indented([line["add"]]), line["back"]]
        return [line["head"], *indented([line["empty"], *walk, *hand])]

    return {
        "level": {
            "map": boards[0]["map"],
            "legend": {**PIT, **boards[0]["legend"]},
            "variants": boards[1:],
            "examine": {"function": "roll_call", "calls": calls},
        },
        "reference": spell(),
        "wrong": {
            "asread": spell(each="asread"),
            "text": spell(keep="text"),
            "byname": spell(keep="named", each="eachnamed"),
            "typed": spell(answer=line["typed"].format(calls[0]["returns"])),
        },
        "shape": f"4 paths of {lengths} rune stones",
        "fills": {},
        "lengths": [count + 1 for count in lengths],
    }


# -- 5: the finale: keys round the start, a ladder up to a guard, a ladder down to another ------------------

LARGEST = "Halt! Which is the largest key in your satchel? Answer with its number."
HELD = "And the key the rune beside me names: is it in your satchel? Answer True or False."
SPOKES = 3  # keys round the start
FINALE = {  # challenge 5's fixed lines
    "head": "qrs pyvzo(jnl=1):",
    "loop": "sbe jbeq va xavtug.ernq().fcyvg():",
    "left": 'vs jbeq == "yrsg":',
    "goleft": "xavtug.whzc(-1, 2 * jnl)",
    "other": "ryfr:",
    "goright": "xavtug.whzc(1, 2 * jnl)",
    "keys": "sbe qk, ql va {}:",
    "out": "xavtug.whzc(qk, ql)",
    "undo": "xavtug.whzc(-qk, -ql)",
    "up": "pyvzo()",
    "down": "pyvzo(-1)",
    "say": "cevag(znk(xavtug.vairagbel))",
    "ask": "cevag(vag(xavtug.ernq()) va xavtug.vairagbel)",
    "last": "cevag(xavtug.vairagbel[-1])",
    "bare": "qrs pyvzo(jnl):",
    "typed": "cevag({})",
}


def carried(rng: random.Random, boards: int) -> tuple[list[list[int]], list[int]]:
    """Each board's key numbers in the order they are picked up, and the number its last rune names. The largest
    key isn't found at the same place in every satchel, no two boards have the same largest, and the named key
    is held on some boards and not on others."""
    while True:
        satchels = [rng.sample(range(2, 40), SPOKES) for _ in range(boards)]
        if len({numbers.index(max(numbers)) for numbers in satchels}) > 1 and len({max(numbers) for numbers in satchels}) == boards:
            break
    held = rng.sample([at % 2 == 0 for at in range(boards)], boards)
    named = [rng.choice(numbers if has else [n for n in range(2, 40) if n not in numbers]) for numbers, has in zip(satchels, held, strict=True)]
    return satchels, named


def finale(spec: dict, rng: random.Random) -> dict | None:
    """Three keys lie one jump from the start, the same jumps on every board. One jump on is a rune that spells
    a ladder up; its top stands beside the first guard's gate, and three jumps go round onto it. One jump on is
    a rune that spells a ladder back down; its last stone has a rune that names a key and stands beside the
    second gate; three jumps go round onto that, and the goal is a jump beyond. The boards share one frame: the
    ladders, the keys' numbers and both answers differ.

    (The sketch had doors on the second ladder. Nothing but `look` tells code a door's name, and every key is in
    the satchel by then anyway, so that part is a second guard: the spec's own fallback.)"""
    heights = spec["ladders"]

    def road_of(up: tuple, down: tuple) -> list[Pos]:
        return laid([foot, *[(side, 2) for side in up], *round_up, second, *[(side, -2) for side in down], *round_down, last])

    def one_way(road: list[Pos]) -> bool:
        return alone([*road, *keys], [*zip(road, road[1:], strict=False), *[(road[0], key) for key in keys]])

    for _ in range(TRIES):  # what the boards share first, then each board's ladders, tried every way
        spokes = rng.sample(KNIGHT_JUMPS, SPOKES + 1)
        foot, second, last = spokes.pop(), rng.choice(KNIGHT_JUMPS), rng.choice(KNIGHT_JUMPS)
        round_up, round_down = rng.choice(ROUNDS), rng.choice(ROUNDS)
        keys, ways = [on((0, 0), spoke) for spoke in spokes], []
        for up, down in heights:
            every = [(a, b) for a in product((1, -1), repeat=up) for b in product((1, -1), repeat=down) if len(set(a)) == len(set(b)) == 2]
            fresh = [pair for pair in rng.sample(every, len(every)) if not any(pair[0][: len(other)] == other or other[: len(pair[0])] == pair[0] for other, _ in ways)]
            found = next((pair for pair in fresh if one_way(road_of(*pair))), None)
            if found is None:
                break
            ways.append(found)
        roads = [road_of(*pair) for pair in ways]
        if len(ways) == len(heights) and fits([*keys, *[stone for road in roads for stone in road]], (SIDE, SIDE)):
            break
    else:
        return None
    (*roads, keys), size = framed([*roads, keys])
    satchels, named = carried(rng, len(roads))
    boards, opened = [], []
    for road, (up, down), numbers, name in zip(roads, ways, satchels, named, strict=True):
        top, bottom = 1 + len(up), 1 + len(up) + 4 + len(down)  # where on the road each ladder ends
        runes = {
            "r": {"tile": "rune", "text": " ".join(WORDS[side] for side in up)},
            "s": {"tile": "rune", "text": " ".join(WORDS[side] for side in down)},
            "k": {"tile": "rune", "text": str(name)},
        }
        gates = {
            "X": {"tile": "gate", "question": LARGEST, "label": "largest", "passphrase": str(max(numbers))},
            "Y": {"tile": "gate", "question": HELD, "label": "held", "passphrase": str(name in numbers)},
        }
        marks = {road[1]: "r", road[top + 4]: "s", road[bottom]: "k", road[top + 3]: "X", road[bottom + 3]: "Y"} | {key: RUNES[at] for at, key in enumerate(keys)}
        drawn = board(road, size, marks)
        boards.append({"map": drawn, "legend": {**keys_of(numbers), **runes, **gates}})
        opened.append({"map": drawn, "legend": {**dict.fromkeys([*keys_of(numbers), *gates], FLOOR), **runes}})
    line = {key: said(value) for key, value in FINALE.items()}
    fetch = [line["keys"].format(spokes), *indented([line["out"], PICK, line["undo"]])]

    def ladder(way: int | str) -> list[str]:
        """A ladder ridden from its rune: `way` is the function's parameter, or 1 or -1 written in place."""
        sides = [JUMP(-1, 2 * way), JUMP(1, 2 * way)] if isinstance(way, int) else [line["goleft"], line["goright"]]
        return [line["loop"], *indented([line["left"], *indented(sides[:1]), line["other"], *indented(sides[1:])])]

    def program(head: str | None = "head", up: list[str] | None = None, say: str = "", back: list[str] | None = None, ask: str = "") -> list[str]:
        """The whole ride: the function (if any), the keys, the way up, the first answer, the way down, the second."""
        function = [line[head], *indented(ladder("way"))] if head else []
        first = [JUMP(*foot), *(up or [line["up"]]), say or line["say"], *jumping(round_up)]
        second_ = [JUMP(*second), *(back or [line["down"]]), ask or line["ask"], *jumping(round_down)]
        return [*function, *fetch, *first, *second_, JUMP(*last)]

    first_up, first_down = ways[0]
    return {
        "level": {"map": boards[0]["map"], "legend": {**PIT, **boards[0]["legend"]}, "variants": boards[1:]},
        "open": {"map": opened[0]["map"], "legend": {**PIT, **opened[0]["legend"]}, "variants": opened[1:]},
        "reference": program(),
        "wrong": {
            "typed": program(
                head=None,
                up=jumping([(side, 2) for side in first_up]),
                say=line["typed"].format(max(satchels[0])),
                back=jumping([(side, -2) for side in first_down]),
                ask=line["typed"].format(named[0] in satchels[0]),
            ),
            "last": program(say=line["last"]),
            "nodefault": program(head="bare"),
            "upagain": program(back=[line["up"]]),
            "inline": program(head=None, up=ladder(1), back=ladder(-1)),
        },
        "shape": f"{len(roads)} boards on a frame of {size}, ladders of {heights} jumps",
        "fills": {},
        "lengths": [len(road) - 1 for road in roads],
    }


MAKERS = {"written": written, "back": out_and_back, "stair": stair, "roll": roll_call, "finale": finale}

# -- the challenges ---------------------------------------------------------------------------------------

LEVELS = [
    {
        "id": "knights-tour-01",
        "set": SET["set"],
        "difficulty": 2,
        "draws_on": [4, 6, 7, 8],
        "kind": "written",
        "seed": 5401,
        "title": "The Written Climb",
        "trains": "A rune's text cut into words, and a choice made for each one",
        "brief": "A ladder of stones, and one rune at its foot, a jump from where your knight stands. The rune spells the way up, a word for every jump: "
        "left or right. Every jump climbs two squares. No two ladders are alike.",
        "api": ["jump", "read"],
        "lengths": [2, 3, 4, 5],
        "hint3": ["said", "Gur ybbc, naq gur pubvpr:\nsbe jbeq va xavtug.ernq().fcyvg():\n    vs jbeq == ...:\n        ...\n    ryfr:\n        ..."],
        "wrong": ["typed", "letters", "early"],
        "hints": [
            "Gur ehar ng gur ynqqre'f sbbg ubyqf bar jbeq sbe rirel whzc. Pbzcner vg jvgu gur obneq: jung qbrf rnpu jbeq qb?",
            "ernq() tvirf gur ehar'f grkg nf bar cvrpr. fcyvg() phgf vg vagb n yvfg bs vgf jbeqf. "
            "N sbe ybbc bire gung yvfg gnxrf bar jbeq n ync, naq na vs qrpvqrf juvpu jnl gb whzc. Gur xavtug unf gb fgnaq ba gur ehar gb ernq vg.",
        ],
        "note": "Gur ersrerapr whzcf bagb gur ehar, phgf vgf grkg vagb jbeqf jvgu fcyvg(), naq ybbcf bire gurz: na vs pubbfrf gur whzc sbe rnpu jbeq. "
        "{yvarf} yvarf sbe n ynqqre bs nal urvtug. Gur ebhgr glcrq bhg sbe bar obneq pbzrf gb {glcrq} yvarf, naq snvyf ba gur bguref.",
    },
    {
        "id": "knights-tour-02",
        "set": SET["set"],
        "difficulty": 3,
        "draws_on": [3, 7, 8],
        "kind": "back",
        "seed": 5402,
        "title": "Out and Back",
        "trains": "A list walked forwards, then backwards: the way back worked out from the way out",
        "brief": "A winding trail of stones leads out to a key. The door it opens is one jump from where your knight starts, and the goal one jump behind the door: "
        "the same two jumps on every board. The examiner calls your spell out_and_back with the way out, a list of jumps, each a (dx, dy) pair. "
        "Nobody hands you the way back, and the trail is the only ground there is.",
        "api": ["jump", "pick_up"],
        "lengths": [3, 4, 5, 6],
        "size": (9, 9),
        "hint3": ["said", "Gur jnl onpx, pbhagrq qbja:\n    sbe v va enatr(yra(ebhgr) - 1, -1, -1):\n        qk, ql = ebhgr[v]\n        xavtug.whzc(..., ...)"],
        "wrong": ["oneway", "sameorder", "nokey", "typed"],
        "hints": [
            "Gur jnl onpx vf gur jnl bhg ntnva: gur fnzr whzcf, rnpu bar ghearq ebhaq, va gur bccbfvgr beqre. Juvpu whzc pbzrf svefg ba gur jnl onpx?",
            "N yvfg'f vgrzf unir cynprf, pbhagrq sebz 0, naq yra() fnlf ubj znal gurer ner. enatr() pna pbhag qbja: sebz gur ynfg cynpr gb 0, jvgu n fgrc bs -1. "
            "Gnxr gur cnve ng rnpu cynpr, hacnpx vg, naq whzc gur bgure jnl: zvahf obgu ahzoref. Cvpx hc gur xrl orsber lbh ghea onpx.",
        ],
        "note": "Gur ersrerapr evqrf gur jnl bhg jvgu n sbe ybbc gung hacnpxf rnpu cnve, cvpxf hc gur xrl, naq pbhagf onpx qbja gur fnzr yvfg jvgu enatr() naq yra(), "
        "whzcvat rnpu cnve gur bgure jnl. Gura gur qbbe naq gur tbny: {yvarf} yvarf.",
    },
    {
        "id": "knights-tour-03",
        "set": SET["set"],
        "difficulty": 3,
        "draws_on": [2, 5, 6, 7],
        "kind": "stair",
        "seed": 5403,
        "title": "The Long Stair",
        "trains": "A while loop over flights nobody counted, a number cut from each rune, and a running total",
        "brief": "A stair of flights, one jump from where your knight stands. A rune at the foot of each flight says how many strides it takes, "
        "and a stride is the same two jumps every time. How many flights there are differs from board to board: the rune on the stair's last stone says you are at the top. "
        "One jump from the top a stone stands beside a guard's gate, and the guard asks how many strides you made in all.",
        "api": ["jump", "read"],
        "flights": [2, 3, 3, 4],
        "most": 6,
        "hint3": ["said", "Gur ybbc, naq gur gbgny:\ngbgny = 0\n...\njuvyr xavtug.ernq().fgnegfjvgu(...):\n    gbgny += ...\ncevag(gbgny)"],
        "wrong": ["typed", "flights", "text", "leak"],
        "hints": [
            "Rirel syvtug'f ehar tvirf n ahzore, naq gur gbc'f ehar tvirf abar. Gur fgevqr arire punatrf: bayl ubj znal gvzrf, naq ubj znal syvtugf.",
            "N juvyr ybbc xrrcf tbvat nf ybat nf vgf grfg vf gehr: urer, nf ybat nf gur ehar haqre gur xavtug fgnegf n syvtug. "
            "Phg gur ahzore bhg bs gur ehar'f grkg naq ghea vg vagb n ahzore jvgu vag(). Xrrc n gbgny sebz orsber gur ybbc, naq nqq rnpu syvtug'f fgevqrf gb vg. "
            "Gur thneq jnagf gur gbgny: cevag vg sebz gur fgbar orfvqr gur tngr.",
        ],
        "note": "Gur ersrerapr unf bar shapgvba, n syvtug: vg phgf gur ahzore bhg bs gur ehar jvgu fcyvg() naq vag(), pyvzof gung znal fgevqrf naq ergheaf gur ahzore. "
        "Gur cebtenz xrrcf n gbgny, pnyyf gur shapgvba va n juvyr ybbc hagvy gur gbc'f ehar, naq cevagf gur gbgny sbe gur thneq: {yvarf} yvarf. "
        "Jvgubhg gur shapgvba vg vf gjb yvarf fubegre.",
    },
    {
        "id": "knights-tour-04",
        "set": SET["set"],
        "difficulty": 4,
        "draws_on": [6, 7, 8],
        "kind": "roll",
        "seed": 5404,
        "title": "Roll Call",
        "trains": "A list of pairs built on the way, put in order, and taken apart again",
        "brief": "Stones in a field, and on each a rune: a knight's name and a number. The examiner calls your spell roll_call with the places of the stones, "
        "a list of (x, y) pairs in the order of the path, and then the place of the goal, one jump past the last stone. "
        "It wants the names handed back as a list, the lowest number first.",
        "api": ["jump", "read", "position"],
        "lengths": [3, 4, 5, 6],
        "size": (9, 9),
        "hint3": [
            "said",
            "Gur cnvef, naq gur anzrf va beqre:\n    jbeqf = xavtug.ernq().fcyvg()\n    ebyy.nccraq((vag(...), ...))\n...\n    sbe ahzore, anzr va fbegrq(ebyy):\n        anzrf.nccraq(...)",
        ],
        "wrong": ["asread", "text", "byname", "typed"],
        "hints": [
            "Rnpu ehar ubyqf n anzr naq n ahzore. Gur rknzvare jnagf gur anzrf, ohg va gur beqre bs gur ahzoref: abg gur beqre lbhe xavtug ernqf gurz va.",
            "fcyvg() phgf n ehar'f grkg vagb gjb jbeqf, naq vag() gheaf gur frpbaq vagb n ahzore. Xrrc gurz nf n cnve, gur ahzore svefg, naq nccraq rnpu cnve gb n yvfg. "
            "fbegrq() chgf n yvfg bs cnvef va beqre ol gurve svefg inyhr. Gura ybbc bire gur fbegrq cnvef, hacnpx rnpu bar, naq ohvyq n arj yvfg bs gur anzrf nybar. "
            "Gur tbny vf bar zber whzc, jbexrq bhg sebz vgf cynpr nf rnpu fgbar'f jnf.",
        ],
        "note": "Gur ersrerapr whzcf gb rnpu fgbar, phgf gur ehar'f grkg jvgu fcyvg() naq nccraqf n cnve gb n yvfg: gur ahzore svefg, ghearq jvgu vag(), gura gur anzr. "
        "Nsgre gur ynfg whzc, gb gur tbny, vg ybbcf bire fbegrq() bs gung yvfg, juvpu chgf gur cnvef va beqre ol gurve ahzoref, naq ohvyqf gur yvfg bs anzrf vg ergheaf: {yvarf} yvarf. "
        "Jvgubhg vag() gur ahzoref jbhyq or grkg, naq grkg vf chg va beqre yrggre ol yrggre, fb 12 jbhyq pbzr orsber 7.",
    },
    {
        "id": "knights-tour-05",
        "set": SET["set"],
        "difficulty": 5,
        "draws_on": [4, 6, 7, 8],
        "kind": "finale",
        "seed": 5405,
        "title": "The Knight's Tour",
        "trains": "Everything the knight has learned, in one ride: a list of pairs, the satchel, text cut into words, and one function used twice",
        "brief": "The finale, in three parts. Three numbered keys lie round the start, each one jump out: the same jumps on every board, but never the same numbers. "
        "One jump on, a rune spells the way up a ladder, left or right for each jump, two squares up every time. At the top a guard asks for your largest key. "
        "Past his gate a second rune spells a ladder back down. The last stone down has a rune that names a key, and the guard beside it asks whether that key is in your satchel. "
        "Lines are short: the limit asks for a function.",
        "api": ["jump", "read", "pick_up", "inventory"],
        "ladders": [(2, 3), (3, 2), (3, 3)],
        "slack": 1,
        "hint3": [
            "said",
            "Bar shapgvba sbe obgu ynqqref, naq gur gjb nafjref:\nqrs pyvzo(jnl=1):\n    sbe jbeq va xavtug.ernq().fcyvg():\n        ...\n\npyvzo()\ncevag(znk(...))\n...\npyvzo(-1)\ncevag(... va xavtug.vairagbel)",
        ],
        "wrong": ["typed", "last", "nodefault", "upagain", "inline"],
        "hints": [
            "Guerr cnegf: gur xrlf ebhaq gur fgneg, n ynqqre hc gb gur svefg thneq, naq n ynqqre onpx qbja gb gur frpbaq. "
            "Jung fgnlf gur fnzr ba rirel obneq, naq jung qbrf lbhe pbqr unir gb svaq bhg?",
            "Gur xrlf yvr gur fnzr whzcf sebz gur fgneg ba rirel obneq: n sbe ybbc bire n yvfg bs cnvef srgpurf gurz, bhg naq onpx. "
            "Obgu ynqqref ner jevggra ba gur ehar ng gurve sbbg, yrsg be evtug sbe rnpu whzc, fb bar shapgvba pna evqr obgu: "
            "tvir vg n cnenzrgre gung vf 1 sbe hc naq -1 sbe qbja, jvgu n qrsnhyg, naq zhygvcyl gur whzc'f frpbaq ahzore ol vg. "
            "znk() svaqf gur ynetrfg xrl va gur fngpury, naq va fnlf jurgure n ahzore vf va n yvfg: cevag jung vg tvirf. "
            "Gur frpbaq thneq'f ehar ubyqf grkg, fb ghea vg vagb n ahzore svefg.",
        ],
        "note": "Gur ersrerapr srgpurf gur guerr xrlf jvgu n sbe ybbc bire n yvfg bs cnvef. Bar shapgvba evqrf n ynqqre sebz gur ehar ng vgf sbbg; "
        "vgf cnenzrgre vf 1 be -1, jvgu n qrsnhyg bs 1, naq zhygvcyvrf rnpu whzc'f frpbaq ahzore, fb gur fnzr obql pyvzof hc naq qbja. "
        "Gur svefg thneq trgf znk() bs gur fngpury, gur frpbaq jurgure gur ehar'f ahzore vf va vg: {yvarf} yvarf. "
        "Jvgu obgu ynqqref jevggra bhg va cynpr vg vf {vayvar} yvarf, bire gur yvzvg.",
    },
]

BUILD, PROBE = writers(0, MAKERS)  # chapter 0: a challenge's files go to its set's folders


def build_one(spec: dict) -> list[str]:
    list_set(SET)
    return BUILD(spec)


if __name__ == "__main__":
    main(LEVELS, build_one, PROBE)
