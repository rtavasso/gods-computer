"""Where things are in God's room, in Blender coordinates (metres, Z up).

three.js sees these as (x, z, -y). src/room/rig.ts repeats the ones the
cutscene needs; tests/unit/room-script.test.ts checks the two agree.
"""

# The room's inside faces at the floor.
ROOM_X0, ROOM_X1 = -2.0, 2.0
ROOM_Y0, ROOM_Y1 = -2.4, 2.4
# The ceiling of the rest of the house (hall, Mom's room, bath, kitchen: house.py).
ROOM_H = 2.6
WALL = 0.1

# God's room is taller than the house round it. Its walls stand straight to
# ROOM_FLARE_Z; the west and south walls then lean out by ROOM_FLARE until
# ROOM_COVE_Z, where all four turn over into a vault that closes round an
# oculus at ROOM_TOP. The north wall (desk) and the east wall (door) stay
# straight. The corners are rounded, more so as the walls lean out.
ROOM_FLARE_Z, ROOM_COVE_Z, ROOM_TOP = 2.3, 3.7, 5.4
ROOM_FLARE = 0.8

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

# The tall arched window in the north wall, to the left of the desk: its
# opening from side to side, and from the sill to the top of the arch.
WIN_X0, WIN_X1 = -1.7, -0.8
WIN_Z0, WIN_Z1 = 0.72, 3.4

# ------------------------------------------------------------------ the house (scenes 6 and 7)
# A short hall runs east from God's door to the kitchen. Three other doors open
# off it: Mom's room and the bathroom on the north side, the linen closet on
# the south side. src/room/house.ts repeats these numbers (a test checks).

# Where God's chair rolls when he stands up (Blender x, y), and how far it turns.
CHAIR_AWAY = (-0.3, 0.62)
CHAIR_AWAY_YAW = 0.5

# The hall's inside faces. Its west end is God's room's east wall.
HALL_X0, HALL_X1 = 2.1, 9.6
HALL_Y0, HALL_Y1 = -2.35, -0.6

# Doors off the hall: centre along x and width. All are 2.05 tall.
MOMDOOR_X, MOMDOOR_W = 3.9, 0.82
CLOSET_X, CLOSET_W = 5.75, 0.7
BATHDOOR_X, BATHDOOR_W = 7.6, 0.78

# Mom's room and the bathroom (inside faces), north of the hall.
MOMROOM_X0, MOMROOM_X1, MOMROOM_Y1 = 2.6, 5.6, 2.6
BATH_X0, BATH_X1, BATH_Y1 = 6.7, 8.7, 1.9

# Mom in her full form, in the middle of her room, in line with her door.
MOM_FULL = (3.9, 1.25, 1.3)

# The kitchen's inside faces; its west wall is open to the hall.
KITCHEN_X0, KITCHEN_X1 = 9.7, 14.2
KITCHEN_Y0, KITCHEN_Y1 = -4.1, 1.2

# The dinner table (centre, size along x and y, top) and God's plate at its west end.
TABLE_C = (12.0, -1.475)
TABLE_W, TABLE_D, TABLE_TOP = 1.5, 0.95, 0.76
PLATE = (11.45, -1.475)
