"""What the computer shows, shared by both art styles (round 4's structure)."""

GAME = {"hw": "#7fcf8e", "nl": "#ff5a4f", "mo": "#4cc3e0", "st": "#e0a84a"}
NAMES = {"hw": "Hello, World", "nl": "Number Line", "mo": "Momentum", "st": "Strata"}
ORDER = ["hw", "nl", "mo", "st"]

# How the current build plays in each game: sign and a short line.
FIT = {
    "hw": ("+", "Prints 1.4× faster"),
    "nl": ("−", "Songs 1.4× faster: the beat stutters"),
    "mo": ("+", "God route open, a bit twitchier"),
    "st": ("±", "Smelts faster, nights come sooner"),
}

# The build: shared constants. lanes = (game, ideal, half-width of its best range).
BUILD = [
    dict(key="TIME", name="Time", v=0.5, lo=-2, hi=2, labels=[(-2, "−2"), (0, "0"), (2, "+2")], shown="+0.5",
         lanes=[("hw", 1.0, 1.0), ("nl", -0.5, 0.75), ("mo", 0.25, 0.75), ("st", 0.75, 0.75)]),
    dict(key="GRAVITY", name="Gravity", v=0.7, was=1.0, lo=0, hi=2, labels=[(0, "0"), (1, "1"), (2, "2")], shown="0.7",
         lanes=[("nl", 0.6, 0.5), ("mo", 0.8, 0.4), ("st", 1.0, 0.4)], flag=("mo", 0.7)),
    dict(key="ENTROPY", name="Entropy", v=0.2, lo=0, hi=1, labels=[(0, "0"), (0.5, "0.5"), (1, "1")], shown="0.2",
         lanes=[("nl", 0.1, 0.25), ("mo", 0.2, 0.3), ("st", 0.45, 0.3)]),
]

COST = 6000
CYCLES = 18400
COMPLEXITY = 342

# Unlocks both ways. (group, game, name, badge, condition, progress, button)
UNLOCKS = [
    ("play", "st", "Strata idles", "NEW", "Smelts while you play", None, "Turn on"),
    ("play", "hw", "Cheaper respecs", "", "Print 5,000 lines", (2140, 5000, "2,140/5,000"), None),
    ("play", "nl", "TIME to −1.0", "", "A on a 4★ song", (0, 1, "best: B"), None),
    ("comp", "mo", "God routes", "OPEN", "While GRAVITY ≤ 0.7", None, None),
    ("comp", "mo", "12 m grapple", "", "Swing route, cup 2", (18.4, 25, "18.4K/25K"), None),
    ("comp", "", "Cooldown", "", "Written at complexity 400", (342, 400, "342/400"), None),
]
SAVED = [("Gap run", "in use"), ("Long day", "16K"), ("Slow songs", "24K")]
