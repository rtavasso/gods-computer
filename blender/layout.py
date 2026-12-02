"""Where things are in God's room, in Blender coordinates (metres, Z up).

three.js sees these as (x, z, -y). src/room/rig.ts repeats the ones the
cutscene needs; tests/unit/room-script.test.ts checks the two agree.
"""

# The room's inside faces.
ROOM_X0, ROOM_X1 = -2.0, 2.0
ROOM_Y0, ROOM_Y1 = -2.4, 2.4
ROOM_H = 2.6
WALL = 0.1

# Desk against the north wall (+Y), God faces it.
DESK_X0, DESK_X1 = -0.55, 0.95
DESK_Y0, DESK_Y1 = 1.68, 2.4
DESK_TOP = 0.76

# The CRT's glass, a separate mesh that takes the live canvas.
SCREEN_CENTER = (0.2, 1.905, 1.06)
SCREEN_W, SCREEN_H = 0.34, 0.255

# God's chair: the root God turns around.
GOD_ROOT = (0.2, 1.22, 0.0)

# The door, in the east wall (+X), hinged on its south edge, opening inward.
DOOR_Y0, DOOR_Y1 = -1.9, -1.05
DOOR_HEIGHT = 2.05
DOOR_HINGE = (2.01, -1.885, 0.0)
DOOR_WIDTH = 0.82

# Mom hovers in the doorway, just inside the room; the game glides her in
# from the hallway as the door opens.
MOM_POS = (1.78, -1.475, 1.12)

# Window in the north wall, to the left of the desk.
WIN_X0, WIN_X1 = -1.75, -0.85
WIN_Z0, WIN_Z1 = 1.0, 1.95
