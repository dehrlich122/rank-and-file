"""The solvability search (M4.3): a route of plain calls per board, found in slices, and never shown."""

import itertools
import json
import sys
import time
from pathlib import Path

import pytest
import yaml

from rankfile import bridge
from rankfile import search as search_module
from rankfile.constraints import code_lines
from rankfile.levels import parse_level
from rankfile.runner import run_level, unmet_objectives
from rankfile.search import (
    CLOCKS,
    EXAMINER,
    GAVE_UP,
    MAX_STATES,
    NO_ROUTE,
    ROUTE,
    WORK_FACTOR,
    RouteSearch,
    Search,
)
from rankfile.world import KNIGHT_JUMPS, World

ROOT = Path(__file__).resolve().parents[2]
LEVEL_FILES = sorted(path for path in (ROOT / "levels").glob("*/*.yaml") if path.name != "chapters.yaml")
OPEN = "G . . .\n. . . .\n. . . .\nP . . .\n"


def made(**changes):
    data = {"id": "my-test", "title": "Mine", "map": OPEN, "api": ["move", "turn_left", "turn_right"]}
    data.update(changes)
    return parse_level(data)


def finish(search: Search) -> dict:
    while not (result := search.step(0.05))["done"]:
        pass
    return result


def test_a_route_is_found_and_counted_in_lines():
    search = RouteSearch(made())
    assert search.run() and search.status == ROUTE
    assert search.lines == 1  # one call walks the whole file


def test_a_walled_in_goal_has_no_route():
    level = made(map="G # . .\n# . . .\n. . . .\nP . . .\n")
    search = RouteSearch(level)
    search.run()
    assert search.status == NO_ROUTE


def test_a_small_cap_gives_up_on_a_board_that_has_a_route():
    search = RouteSearch(made(), max_states=3)
    search.run()
    assert search.status == GAVE_UP and search.actions == []
    assert search.positions == 3  # it never says it looked at more than its limit


def test_obstacles_that_tick_with_the_code_cannot_be_judged():
    level = made(enemies=[{"kind": "patrol", "route": ["b2", "b3"], "clock": "line"}])
    search = RouteSearch(level)
    assert search.run() and search.status == CLOCKS and search.positions == 0


def test_an_examiner_level_is_declined_at_once_before_any_board_is_searched():
    level = made(examine={"function": "gallop", "calls": [{"args": [1], "board": 1}, {"args": [2], "board": 2}]}, variants=[{"map": "G .\nP .\n"}])
    search = RouteSearch(level)
    assert search.run() and search.status == EXAMINER and search.positions == 0 and search.actions == []
    clocked = made(examine={"function": "gallop", "calls": [{}]}, enemies=[{"kind": "patrol", "route": ["b2", "b3"], "clock": "line"}])
    assert RouteSearch(clocked).status == EXAMINER  # not "clocks"


def test_the_search_reports_an_examiner_level_as_one_result_not_one_per_call():
    level = made(examine={"function": "gallop", "calls": [{"args": [1], "board": 1}, {"args": [2], "board": 2}]}, variants=[{"map": "G .\nP .\n"}])
    search = Search(level)
    result = search.step(0.05)
    assert result["done"] and search.done and result["cases"] == 1
    assert [r["status"] for r in result["results"]] == [EXAMINER]


VAULT = {"map": "G . D .\nK . . .\nP . . .\n", "legend": {"K": {"tile": "key", "name": "brass"}, "D": {"tile": "door", "key": "brass"}}}
KNIGHT = {"piece": "knight", "api": ["jump", "wait", "pick_up"]}
JUMPER = {"piece": "knight", "api": ["jump"]}
NEAR = "G . .\n. . .\n. P .\n"  # a knight on b1 is one jump from the goal on a3
# The goal's only landings are b1 (a door) and c2 (a wall), and the only way on to b1 is from c3: so it takes the key on c1.
DOORED = "G . .\n. . #\nP D K\n"
DOORED_LEGEND = {"K": {"tile": "key", "name": "brass"}, "D": {"tile": "door", "key": "brass"}}


def test_a_knight_one_jump_from_the_goal_has_a_route_of_one_line():
    search = RouteSearch(made(**JUMPER, map=NEAR))
    assert search.run() and search.status == ROUTE and search.lines == 1
    result = finish(Search(made(**JUMPER, map=NEAR)))
    assert [(r["status"], r["lines"]) for r in result["results"]] == [(ROUTE, 1)]


def test_a_knight_whose_goal_no_jump_reaches_has_no_route():
    search = RouteSearch(made(**JUMPER, map="G .\nP .\n"))  # nowhere to jump on a board of two files and two ranks
    assert search.run() and search.status == NO_ROUTE and search.actions == []


def test_a_knight_takes_a_key_to_open_the_door_in_front_of_its_goal_and_the_pick_up_is_a_line():
    search = RouteSearch(made(**KNIGHT, map=DOORED, legend=DOORED_LEGEND))
    assert search.run() and search.status == ROUTE
    assert search.lines == 7  # six jumps, through the key's stone, the door and on to the goal, and the pick-up
    assert sum(action[0] == "pick_up" for action in search.actions) == 1


def test_the_same_board_with_the_key_out_of_reach_has_no_route():
    unreachable = "G . .\n. K #\nP D .\n"  # no jump lands on the middle of a board of three by three
    search = RouteSearch(made(**KNIGHT, map=unreachable, legend=DOORED_LEGEND))
    assert search.run() and search.status == NO_ROUTE


def test_a_key_is_not_picked_up_when_the_level_gives_the_knight_no_pick_up():
    search = RouteSearch(made(piece="knight", api=["jump", "wait"], map=DOORED, legend=DOORED_LEGEND))
    assert search.run() and search.status == NO_ROUTE


def test_a_door_whose_key_is_only_on_the_other_board_shuts_this_board_and_the_other_is_judged_on_its_own():
    keyless = {"map": DOORED.replace("K", "."), "legend": {"D": {"tile": "door", "key": "brass"}}}
    result = finish(Search(made(**KNIGHT, map=DOORED, legend=DOORED_LEGEND, variants=[keyless])))
    assert result["cases"] == 2 and [(r["status"], r["lines"]) for r in result["results"]] == [(ROUTE, 7), (NO_ROUTE, None)]
    swapped = finish(Search(made(**KNIGHT, map=keyless["map"], legend=keyless["legend"], variants=[{"map": DOORED, "legend": DOORED_LEGEND}])))
    assert [r["status"] for r in swapped["results"]] == [NO_ROUTE, ROUTE]


def test_a_level_with_keys_is_one_result_per_board_and_never_declined():
    other = {"map": ". . . .\n. K . G\n. . P .\n", "legend": {"K": {"tile": "key", "name": "brass"}}}
    level = made(**KNIGHT, map="G D\n. P\n", legend={"D": {"tile": "door", "key": "brass"}}, variants=[other])
    result = finish(Search(level))
    assert result["cases"] == 2 and [r["status"] for r in result["results"]] == [NO_ROUTE, ROUTE]  # the first board can't be left, the second is jumped
    assert "keys" not in json.dumps(result)
    assert not hasattr(search_module, "KEYS")


def test_a_pawn_level_has_the_pawns_actions_only():
    assert search_module._actions(made()) == [("move",), ("turn_left",), ("turn_right",)]
    everything = ["move", "turn_left", "turn_right", "wait", "capture_left", "capture_right", "bridge", "look", "read"]
    names = [action[0] for action in search_module._actions(made(api=everything, objectives=["reach_goal", {"say": "hi"}]))]
    assert names == ["move", "turn_left", "turn_right", "wait", "capture_left", "capture_right", "bridge", "say"]


def test_a_knight_has_every_jump_and_its_wait_and_pick_up_when_the_level_gives_them():
    jumps = [("jump", dx, dy) for dx, dy in KNIGHT_JUMPS]
    assert len(jumps) == 8
    assert search_module._actions(made(piece="knight", api=["jump", "wait", "pick_up", "look", "read"])) == jumps + [("wait",), ("pick_up",)]
    assert search_module._actions(made(**JUMPER)) == jumps
    assert search_module._actions(made(piece="knight", api=["wait"])) == jumps + [("wait",)]  # the jump is always there
    assert search_module._actions(made(**JUMPER, objectives=["reach_goal", {"say": "hi"}])) == jumps + [("say", "hi")]


def test_a_jump_costs_a_line_each():
    search = RouteSearch(made(**JUMPER, map="G . . .\n. . . .\n. . . .\nP . . .\n"))
    assert search.run() and search.status == ROUTE and search.lines == len(search.actions) > 1


def test_a_knight_is_remembered_without_its_facing_and_a_pawn_with_it():
    knight = World(made(**JUMPER))
    turned = knight.copy()
    turned.facing = turned.facing.turned_left()
    assert search_module._key(knight, "jump", frozenset()) == search_module._key(turned, "jump", frozenset())
    pawn = World(made())
    veered = pawn.copy()
    veered.facing = veered.facing.turned_left()
    assert search_module._key(pawn, "move", frozenset()) != search_module._key(veered, "move", frozenset())


def test_a_position_remembers_what_the_satchel_holds_through_the_stones_picked_up():
    level = made(**KNIGHT, map=DOORED, legend=DOORED_LEGEND)
    before, after = World(level), World(level)
    after.pos = (2, 0)
    after.pick_up()
    assert sorted(after.collected) == [(2, 0)] and after.inventory == ["brass"]
    assert search_module._key(before, "", frozenset()) != search_module._key(after, "", frozenset())


def test_a_position_remembers_whether_a_gone_foe_was_captured_or_fell():
    level = made(enemies=[{"kind": "patrol", "route": ["b2", "b3"]}])
    captured, fallen = World(level), World(level)
    for world, was_captured in ((captured, True), (fallen, False)):
        world.foes[0].gone, world.foes[0].captured = True, was_captured
    assert search_module._key(captured, "", frozenset()) != search_module._key(fallen, "", frozenset())


def test_an_examiner_level_with_a_key_stays_an_examiner_level_and_a_clocked_one_stays_clocked():
    level = made(**KNIGHT, **VAULT, examine={"function": "gallop", "calls": [{}]})
    assert RouteSearch(level).status == EXAMINER
    assert [r["status"] for r in finish(Search(level))["results"]] == [EXAMINER]  # once, not once per board
    clocked = made(**KNIGHT, **VAULT, enemies=[{"kind": "patrol", "route": ["b2", "b3"], "clock": "line"}])
    assert RouteSearch(clocked).status == CLOCKS


def test_a_level_without_keys_or_doors_is_still_searched():
    assert RouteSearch(made()).run() and finish(Search(made()))["results"][0]["status"] == ROUTE


def test_a_slice_stops_after_its_time_and_carries_on_where_it_was():
    search = RouteSearch(made(map="G . . . . . . .\n. . . . . . . .\n. . . . . . . .\nP . . . . . . .\n"))
    assert search.run(0.0) is False and search.status is None
    assert search.run() is True and search.status == ROUTE


def test_each_hidden_goal_square_and_each_board_is_its_own_case():
    hidden = Search(made(map="? . ?\n. . .\nP . .\n"))
    assert [case.label for case in hidden.cases] == ["a3", "c3"]
    boards = Search(made(variants=[{"map": "G .\nP .\n"}, {"map": "G #\n# P\n"}]))
    assert [case.label for case in boards.cases] == ["board 1", "board 2", "board 3"]
    result = finish(boards)
    assert [r["status"] for r in result["results"]] == [ROUTE, ROUTE, NO_ROUTE]


def test_what_a_step_reports_is_counts_and_words_never_a_route():
    result = finish(Search(made(map="? . ?\n. . .\nP . .\n")))
    assert result["cases"] == 2 and result["unit"] == "place" and len(result["results"]) == 2
    assert set(result["results"][0]) == {"label", "where", "status", "lines", "positions"}
    assert "actions" not in json.dumps(result) and "move" not in json.dumps(result)


def test_a_step_names_the_levels_piece_and_nothing_else_new_and_never_a_route():
    for level, piece in ((made(), "pawn"), (made(**KNIGHT, map=DOORED, legend=DOORED_LEGEND), "knight")):
        result = finish(Search(level))
        assert result["piece"] == piece
        assert set(result) == {"done", "case", "cases", "unit", "piece", "positions", "results"}
        assert set(result["results"][0]) == {"label", "where", "status", "lines", "positions"}
        assert "actions" not in json.dumps(result) and "jump" not in json.dumps(result) and "pick_up" not in json.dumps(result)


GATE = {"D": {"tile": "gate", "passphrase": "open"}}
WALLED_GATE = "G # . .\n# . . .\n. . D .\nP . . .\n"  # the goal is walled in, and a gate stands where it doesn't help
KNIGHT_GATE = "G . . .\n. . . .\n. . D .\nP . . .\n"


def searched(level, cap=400_000) -> RouteSearch:
    search = RouteSearch(level, cap)
    search.run()
    return search


def test_a_phrase_that_opens_nothing_does_not_keep_a_walled_in_pawn_board_searching():
    plain = searched(made(map="G # . .\n# . . .\n. . . .\nP . . .\n"))
    gated = searched(made(map=WALLED_GATE, legend=GATE), cap=2000)
    assert plain.status == gated.status == NO_ROUTE
    assert gated.positions < 4 * plain.positions  # not near the cap


@pytest.mark.parametrize("legend, say", [(GATE, ""), ({"D": {"tile": "gate", "passphrase": "open", "question": "What opens a door?"}}, ""), ({}, "open")], ids=["a gate", "a gate that asks", "an objective phrase"])
def test_a_phrase_on_a_knight_board_is_tried_and_counted_without_the_search_running_on(legend, say):
    level = made(**JUMPER, map=KNIGHT_GATE if legend else OPEN, legend=legend, objectives=["reach_goal", {"say": say}] if say else ["reach_goal"])
    search = searched(level)
    plain = searched(made(**JUMPER, map=OPEN))
    assert search.status == ROUTE and search.positions < 200  # a jump flies over a gate, so only an objective's phrase is on the route
    assert (("say", "open") in search.actions) == bool(say)
    assert search.lines == plain.lines + bool(say)


def test_a_phrase_that_opens_the_only_way_to_the_goal_is_still_a_route_with_the_say_counted():
    walled = "G . . .\n# # D #\n. . . .\nP . . .\n"
    shut = searched(made(map=walled.replace("D", "#")))
    through = searched(made(map=walled, legend=GATE))
    assert shut.status == NO_ROUTE
    assert through.status == ROUTE and ("say", "open") in through.actions
    assert through.lines > 1  # the walk, the say and the walk on are separate lines


def test_a_phrase_an_objective_asks_for_is_said_on_the_route_and_counted():
    without = searched(made())
    asked = searched(made(objectives=["reach_goal", {"say": "hello"}]))
    assert asked.status == ROUTE and ("say", "hello") in asked.actions
    assert asked.lines == without.lines + 1


def test_the_check_goes_through_the_bridge_in_slices():
    started = json.loads(bridge.solve_start(json.dumps({"id": "x", "title": "x", "map": OPEN, "api": ["move"]})))
    assert started == {"ok": True, "cases": 1}
    while not (progress := json.loads(bridge.solve_step(0.05)))["done"]:
        pass
    assert progress["results"][0]["status"] == ROUTE
    refused = json.loads(bridge.solve_start(json.dumps({"id": "x"})))
    assert refused["ok"] is False and "error" in refused


def test_a_solve_step_with_nothing_running_names_every_field_a_step_has():
    bridge._search = None
    idle = json.loads(bridge.solve_step(0.05))
    busy = finish(Search(made()))
    assert set(idle) == set(busy) and idle["piece"] == "" and idle["done"] is True


@pytest.mark.parametrize("path", LEVEL_FILES, ids=lambda path: path.stem)
def test_every_repo_board_gets_the_same_answer_sliced_or_whole(path):
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    level = parse_level(data)
    sliced = finish(Search(level, max_states=400_000))["results"]
    if level.examine:  # declined whole, one case for the level (M5.2-4b-3)
        assert [(r["status"], r["lines"]) for r in sliced] == [(EXAMINER, None)]
        one = RouteSearch(level, 400_000)
        one.run()
        assert one.status == EXAMINER
        return
    whole = []
    for case in level.cases():
        one = RouteSearch(case.level, 400_000)
        one.run()
        whole.append((one.status, one.lines if one.status == ROUTE else None))
    assert [(r["status"], r["lines"]) for r in sliced] == whole
    # A level in the repo can always be solved by plain calls of its piece (walking, or jumping and picking up), or
    # its clocks are beyond the search: for every piece alike. The message names the file, never what was found.
    assert all(status != NO_ROUTE for status, _ in whole), path.stem


def test_the_lines_counted_are_the_lines_of_the_code_the_scripts_write():
    sys.path.insert(0, str(ROOT / "scripts"))
    import solve

    for path in LEVEL_FILES:
        level = parse_level(yaml.safe_load(path.read_text(encoding="utf-8")))
        for case in level.cases():
            search = RouteSearch(case.level, 400_000)
            search.run()
            if search.status == ROUTE:
                assert search.lines == code_lines("\n".join(solve.write_code(case.level, search.actions))), (path.stem, case.label)


def test_the_code_written_for_a_knights_route_solves_its_board():
    sys.path.insert(0, str(ROOT / "scripts"))
    import solve

    for level in (made(**JUMPER, map=OPEN), made(**KNIGHT, map=DOORED, legend=DOORED_LEGEND)):
        search = searched(level)
        assert search.status == ROUTE and any(action[0] == "jump" for action in search.actions)
        code = chr(10).join(solve.write_code(level, search.actions))
        assert run_level(level, code).status == "solved"


# The hard limits (M5.3-S): no board may run for ever or eat the machine.
ENDLESS = "G # . .\n# . . .\n. . . .\nP . . .\n"  # the goal is walled in, so only a limit can end a search that never repeats


def endless(monkeypatch) -> list:
    """Make every step land on a position never seen before; returns the entries pushed onto the frontier."""
    fresh, pushed = itertools.count(), []
    monkeypatch.setattr(search_module, "_key", lambda *_: next(fresh))
    real_push = search_module.heappush
    monkeypatch.setattr(search_module, "heappush", lambda queue, entry: (pushed.append(entry), real_push(queue, entry))[1])
    return pushed


def test_the_work_a_search_may_do_is_a_multiple_of_its_state_cap():
    assert RouteSearch(made(), max_states=7).max_work == WORK_FACTOR * 7
    assert RouteSearch(made()).max_work == WORK_FACTOR * MAX_STATES
    assert RouteSearch(made(), max_work=5).max_work == 5


def test_a_search_that_has_done_its_work_gives_up_on_a_board_that_has_a_route():
    search = RouteSearch(made(map="G . . . . . . .\n. . . . . . . .\n. . . . . . . .\nP . . . . . . .\n"), max_work=2)
    assert search.run() is True
    assert search.status == GAVE_UP and search.actions == [] and search.work == 3
    assert search.positions <= search.max_states


def test_a_search_that_never_repeats_a_position_is_stopped_by_its_work_cap_with_flat_memory(monkeypatch):
    pushed = endless(monkeypatch)
    search = RouteSearch(made(map=ENDLESS, api=["move", "turn_left", "turn_right", "wait"]), max_states=10**9, max_work=3000)
    started = time.perf_counter()
    assert search.run() is True
    assert time.perf_counter() - started < 1
    assert search.status == GAVE_UP and search.work == 3001
    assert len(pushed) == 3000  # nothing was pushed after the limit
    assert len({len(entry) for entry in pushed}) == 1  # an entry is the same size at any depth...
    assert all(entry[4] is None or (len(entry[4]) == 2 and isinstance(entry[4][1], tuple)) for entry in pushed)  # ...a link, not a route
    assert search._queue == [] and search._best == {}  # the frontier is dropped once it gives up


def test_a_route_is_rebuilt_from_its_links_in_order():
    level = made(map="G . . .\n# # # .\n. . . .\nP . . .\n")
    search = searched(level)
    assert search.status == ROUTE and len(search.actions) > 3
    world = World(level)
    for action in search.actions:  # played in the order given, the route reaches the goal
        world = search_module._try(level, world, action)
        assert world is not None
    assert not unmet_objectives(level, world, "")


def test_run_with_no_slice_gives_up_at_its_default_deadline(monkeypatch):
    endless(monkeypatch)
    monkeypatch.setattr(search_module, "RUN_SECONDS", -1.0)  # already past
    search = RouteSearch(made(map=ENDLESS), max_states=10**9, max_work=10**9)
    assert search.run() is True and search.status == GAVE_UP


def test_the_default_deadline_follows_the_clock(monkeypatch):
    endless(monkeypatch)
    now = itertools.count(step=10.0)  # each look at the clock is ten seconds later
    monkeypatch.setattr(search_module.time, "perf_counter", lambda: next(now))
    search = RouteSearch(made(map=ENDLESS), max_states=10**9, max_work=10**9)
    assert search.run() is True and search.status == GAVE_UP
    assert 0 < search.work <= 20  # about RUN_SECONDS / 10 looks at the clock


def test_a_slice_is_not_cut_short_by_the_default_deadline(monkeypatch):
    monkeypatch.setattr(search_module, "RUN_SECONDS", -1.0)
    search = RouteSearch(made())
    assert search.run(5.0) is True and search.status == ROUTE  # a given slice has its own deadline
    sliced = RouteSearch(made())
    assert sliced.run(0.0) is False and sliced.status is None  # and is still just a pause
