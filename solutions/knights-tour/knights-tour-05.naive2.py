# expect: error GateLockedError
def climb(way=1):
    for word in knight.read().split():
        if word == "left":
            knight.jump(-1, 2 * way)
        else:
            knight.jump(1, 2 * way)
for dx, dy in [(2, 1), (-1, -2), (-2, -1)]:
    knight.jump(dx, dy)
    knight.pick_up()
    knight.jump(-dx, -dy)
knight.jump(2, -1)
climb()
print(knight.inventory[-1])
knight.jump(-1, 2)
knight.jump(2, 1)
knight.jump(-1, -2)
knight.jump(2, 1)
climb(-1)
print(int(knight.read()) in knight.inventory)
knight.jump(2, -1)
knight.jump(-2, -1)
knight.jump(1, 2)
knight.jump(1, 2)
