# expect: error TypeError
def flight():
    strides = knight.read().split()[1]
    for i in range(strides):
        knight.jump(-2, -1)
        knight.jump(1, 2)
    return strides
total = 0
knight.jump(-1, 2)
while knight.read().startswith("Climb"):
    total += flight()
knight.jump(-1, 2)
print(total)
knight.jump(-2, 1)
knight.jump(-1, -2)
knight.jump(2, 1)
knight.jump(-1, -2)
