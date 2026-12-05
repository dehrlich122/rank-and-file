# expect: incomplete
def roll_call(stones, goal):
    roll = []
    for x, y in stones:
        here_x, here_y = knight.position
        knight.jump(x - here_x, y - here_y)
        words = knight.read().split()
        roll.append((words[0], int(words[1])))
    x, y = goal
    here_x, here_y = knight.position
    knight.jump(x - here_x, y - here_y)
    names = []
    for name, number in sorted(roll):
        names.append(name)
    return names
