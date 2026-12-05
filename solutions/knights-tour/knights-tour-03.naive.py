# expect: lost
knight.jump(-1, 2)
for i in range(1):
    knight.jump(-2, -1)
    knight.jump(1, 2)
for i in range(2):
    knight.jump(-2, -1)
    knight.jump(1, 2)
for i in range(1):
    knight.jump(-2, -1)
    knight.jump(1, 2)
knight.jump(-1, 2)
print(4)
knight.jump(-2, 1)
knight.jump(-1, -2)
knight.jump(2, 1)
knight.jump(-1, -2)
