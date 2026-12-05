# expect: incomplete
def roll_call(stones, goal):
    roll = []
    for x, y in stones:
        here_x, here_y = knight.position
        knight.jump(x - here_x, y - here_y)
        words = knight.read().split()
        roll.append((words[1], words[0]))
    x, y = goal
    here_x, here_y = knight.position
    knight.jump(x - here_x, y - here_y)
    names = []
    for number, name in sorted(roll):
        names.append(name)
    return names
