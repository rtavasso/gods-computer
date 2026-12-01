# The economy map

Generated from `src/core/economy/defs.ts` by `npm run economy`. Don’t edit by hand: a unit test fails when this file is out of date.

Arrows: `-->` makes, `==>` pays or takes, `-.->` reads (a number is worked out from it), `--o` opens (it must hold first).
Shapes: stadium currency, double box score, box stat, parallelogram purchasable, diamond gate, circle generator, cylinder converter, hexagon reset, flag a game’s own fact or a milestone or event, rounded box an effect, double box a record, cylinder a pool, trapezoid an automator.

```mermaid
flowchart LR
  subgraph g0["Currencies and scores"]
    currency_cycles(["Cycles"])
    currency_output(["Output"])
    currency_material(["Material"])
    currency_insight(["Insight"])
    score_complexity[["God’s complexity"]]
    score_written[["Games written"]]
    score_tests[["Passing tests"]]
  end
  subgraph g1["Flows"]
    gen_cpu(("CPU"))
    gen_mining(("Mining"))
    gen_clock(("CLOCK"))
    gen_threads(("Threads"))
    gen_processes(("Processes"))
    gen_cores(("Cores"))
    gen_games(("Running games"))
    conv_compiler[("Compiler")]
    conv_bin[("Bin")]
    conv_pipe[("Pipe")]
    conv_respec[("Recompile god.conf")]
    reset_reflection{{"Reflection"}}
  end
  subgraph g2["Stats"]
    stat_cycleMult["Cycle multiplier"]
    stat_cpuFlops["CPU FLOPS"]
    stat_threadRate["FLOPS per thread"]
    stat_threadFlops["Thread FLOPS"]
    stat_processRate["Threads per process"]
    stat_coreRate["Processes per core"]
    stat_flops["FLOPS"]
    stat_mining["Cycles per spare FLOP"]
    stat_requirement["FLOPS requirement"]
    stat_clock["Cycles per CLOCK press"]
    stat_cyclesPerOutput["Cycles per output"]
    stat_memory["Memory"]
    stat_offlineCap["Time away that counts"]
    stat_recompile["Recompile seconds"]
    stat_pipeLimit["Pipes at once"]
    stat_knowledge["Knowledge"]
    stat_outputMult["Output multiplier"]
    stat_grant["Pipe tuning"]
    stat_refactorAt["Refactor threshold"]
  end
  subgraph g3["Computer upgrades and installs"]
    upgrade_cpu[/"Overclock CPU"/]
    upgrade_compiler[/"Compiler optimizations"/]
    upgrade_memory[/"Add memory"/]
    upgrade_bin[/"mkdir /bin"/]
    upgrade_workbench[/"Open the case"/]
    upgrade_godconf[/"Write /etc/god.conf"/]
    upgrade_fader_TIME[/"The TIME fader"/]
    upgrade_fader_ENTROPY[/"The ENTROPY fader"/]
    upgrade_fader_GRAVITY[/"The GRAVITY fader"/]
    upgrade_profiler[/"Install a profiler"/]
    upgrade_shell[/"Install /bin/sh"/]
  end
  subgraph g4["The machine: generator tiers"]
    machine_threads[/"Threads"/]
    machine_processes[/"Processes"/]
    machine_cores[/"Cores"/]
  end
  subgraph g5["Parts"]
    part_toolchain[/"Toolchain"/]
    part_clock[/"Clock"/]
    part_bus[/"Bus"/]
    part_ram[/"RAM"/]
    part_cooling[/"Cooling"/]
    part_scheduler[/"Scheduler"/]
  end
  subgraph g6["God’s constants"]
    meta_THINKING_SPEED[/"THINKING_SPEED"/]
    meta_PARALLELISM[/"PARALLELISM"/]
    meta_FORESIGHT[/"FORESIGHT"/]
    meta_HABIT[/"HABIT"/]
    meta_BLUEPRINTS[/"BLUEPRINTS"/]
    meta_INTUITION[/"INTUITION"/]
  end
  subgraph g7["Each game"]
    source_runTime>"Time this run"]
    source_refactors>"Refactors"]
    source_version>"Version"]
    source_ran>"Seconds run"]
    source_corrupted>"Corruption"]
    source_focus>"Open game"]
    source_game_rate>"A game’s cycles per output"]
    source_flow>"Pipe flow"]
    source_tierFlops>"A tier’s FLOPS"]
    source_installed>"What is installed"]
    shared_TIME>"TIME"]
    shared_ENTROPY>"ENTROPY"]
    shared_GRAVITY>"GRAVITY"]
    tier_threads>"Threads running"]
    tier_processes>"Processes running"]
    tier_cores>"Cores running"]
    constant[/"A game’s constant"/]
  end
  subgraph g8["Gates"]
    gate_write{"Write a game"}
    gate_boot{"Boot a game"}
    gate_expose{"Expose a constant"}
    gate_refactor{"Refactor a game"}
    gate_reflect{"Reflect"}
    gate_pipe{"Pipe one game into another"}
    gate_bin{"Route a game to the bin"}
    gate_build{"Set a constant in god.conf"}
    gate_background{"Run a game in the background"}
  end
  subgraph g9["Systems: milestones, records, events, effects, pools, automators"]
    milestone_output>"Output milestones"]
    milestone_tests>"Tests"]
    milestone_reflection_1>"Reflection 1: the CPU remembers"]
    milestone_reflection_2>"Reflection 2: the compiler remembers"]
    milestone_reflection_3>"Reflection 3: refactor by itself"]
    milestone_reflection_4>"Reflection 4: installs stay"]
    milestone_reflection_5>"Reflection 5: cron"]
    effect_blessing("A blessing")
    event_prayer>"Prayers"]
    record_peak[["Best this run"]]
    record_best[["Best ever"]]
    pool_flops[("FLOPS")]
    pool_memory[("Memory")]
    auto_refactor[\"cron: refactor"\]
    auto_cron[\"cron: upgrade"\]
  end
  record_peak -.-> score_complexity
  part_toolchain -.-> score_complexity
  part_clock -.-> score_complexity
  part_bus -.-> score_complexity
  part_ram -.-> score_complexity
  part_cooling -.-> score_complexity
  part_scheduler -.-> score_complexity
  conv_pipe -.-> score_complexity
  gate_write -.-> score_written
  milestone_tests -.-> score_tests
  reset_reflection -.-> source_runTime
  gate_refactor -.-> source_refactors
  gate_refactor -.-> source_version
  gen_games -.-> source_ran
  conv_pipe -.-> source_corrupted
  gen_games -.-> source_flow
  stat_cyclesPerOutput -.-> source_flow
  constant -.-> source_installed
  conv_respec -.-> shared_TIME
  conv_respec -.-> shared_ENTROPY
  conv_respec -.-> shared_GRAVITY
  machine_threads -.-> tier_threads
  machine_processes -.-> tier_processes
  machine_cores -.-> tier_cores
  gen_games -.-> milestone_output
  gate_write -.-> milestone_tests
  gate_refactor -.-> milestone_tests
  milestone_output -.-> milestone_tests
  reset_reflection -.-> milestone_tests
  event_prayer -.-> milestone_tests
  conv_pipe -.-> milestone_tests
  meta_THINKING_SPEED -.-> stat_cycleMult
  part_clock -.-> stat_cycleMult
  score_tests -.-> stat_cycleMult
  effect_blessing -.-> stat_cycleMult
  upgrade_cpu -.-> stat_cpuFlops
  tier_threads -.-> stat_threadFlops
  stat_threadRate -.-> stat_threadFlops
  stat_cpuFlops -.-> stat_flops
  stat_threadFlops -.-> stat_flops
  stat_cycleMult -.-> stat_mining
  source_tierFlops -.-> stat_requirement
  source_installed -.-> stat_requirement
  stat_cpuFlops -.-> stat_clock
  stat_mining -.-> stat_clock
  source_game_rate -.-> stat_cyclesPerOutput
  upgrade_compiler -.-> stat_cyclesPerOutput
  stat_cycleMult -.-> stat_cyclesPerOutput
  part_ram -.-> stat_memory
  meta_PARALLELISM -.-> stat_memory
  part_scheduler -.-> stat_offlineCap
  part_cooling -.-> stat_recompile
  part_bus -.-> stat_pipeLimit
  source_refactors -.-> stat_knowledge
  meta_INTUITION -.-> stat_knowledge
  stat_knowledge -.-> stat_outputMult
  source_corrupted -.-> stat_outputMult
  part_scheduler -.-> stat_outputMult
  source_focus -.-> stat_outputMult
  part_bus -.-> stat_grant
  source_flow -.-> stat_grant
  source_version -.-> stat_refactorAt
  source_refactors -.-> stat_refactorAt
  meta_HABIT -.-> stat_refactorAt
  currency_cycles ==> upgrade_cpu
  reset_reflection -.-> upgrade_cpu
  score_written --o upgrade_compiler
  currency_cycles ==> upgrade_compiler
  reset_reflection -.-> upgrade_compiler
  score_written --o upgrade_memory
  currency_cycles ==> upgrade_memory
  reset_reflection -.-> upgrade_memory
  score_written --o upgrade_bin
  currency_cycles ==> upgrade_bin
  reset_reflection -.-> upgrade_bin
  upgrade_bin --o upgrade_workbench
  currency_cycles ==> upgrade_workbench
  reset_reflection -.-> upgrade_workbench
  score_written --o upgrade_godconf
  currency_cycles ==> upgrade_godconf
  reset_reflection -.-> upgrade_godconf
  upgrade_godconf --o upgrade_fader_TIME
  shared_TIME --o upgrade_fader_TIME
  currency_cycles ==> upgrade_fader_TIME
  reset_reflection -.-> upgrade_fader_TIME
  upgrade_godconf --o upgrade_fader_ENTROPY
  shared_ENTROPY --o upgrade_fader_ENTROPY
  currency_cycles ==> upgrade_fader_ENTROPY
  reset_reflection -.-> upgrade_fader_ENTROPY
  upgrade_godconf --o upgrade_fader_GRAVITY
  shared_GRAVITY --o upgrade_fader_GRAVITY
  currency_cycles ==> upgrade_fader_GRAVITY
  reset_reflection -.-> upgrade_fader_GRAVITY
  upgrade_godconf --o upgrade_profiler
  currency_cycles ==> upgrade_profiler
  reset_reflection -.-> upgrade_profiler
  upgrade_bin --o upgrade_shell
  score_written --o upgrade_shell
  currency_cycles ==> upgrade_shell
  reset_reflection -.-> upgrade_shell
  currency_cycles ==> machine_threads
  machine_threads --o machine_processes
  currency_cycles ==> machine_processes
  score_complexity --o machine_cores
  currency_cycles ==> machine_cores
  upgrade_workbench --o part_toolchain
  score_written --o part_toolchain
  record_peak --o part_toolchain
  currency_cycles ==> part_toolchain
  currency_material ==> part_toolchain
  upgrade_workbench --o part_clock
  score_written --o part_clock
  record_peak --o part_clock
  currency_cycles ==> part_clock
  currency_material ==> part_clock
  upgrade_workbench --o part_bus
  score_written --o part_bus
  record_peak --o part_bus
  currency_cycles ==> part_bus
  currency_material ==> part_bus
  upgrade_workbench --o part_ram
  score_written --o part_ram
  record_peak --o part_ram
  currency_cycles ==> part_ram
  currency_material ==> part_ram
  upgrade_workbench --o part_cooling
  score_written --o part_cooling
  record_peak --o part_cooling
  currency_cycles ==> part_cooling
  currency_material ==> part_cooling
  upgrade_workbench --o part_scheduler
  score_written --o part_scheduler
  record_peak --o part_scheduler
  currency_cycles ==> part_scheduler
  currency_material ==> part_scheduler
  currency_insight ==> meta_THINKING_SPEED
  currency_insight ==> meta_PARALLELISM
  currency_insight ==> meta_FORESIGHT
  currency_insight ==> meta_HABIT
  currency_insight ==> meta_BLUEPRINTS
  currency_insight ==> meta_INTUITION
  gate_write --o constant
  gate_expose --o constant
  pool_flops --o constant
  stat_requirement --o constant
  currency_cycles ==> constant
  part_toolchain -.-> constant
  score_written --o gate_write
  score_complexity --o gate_write
  currency_material --o gate_write
  stat_flops --o gate_write
  stat_requirement --o gate_write
  currency_material ==> gate_write
  gate_write --o gate_boot
  pool_flops --o gate_boot
  stat_requirement --o gate_boot
  source_ran --o gate_expose
  record_peak --o gate_expose
  currency_cycles --o gate_expose
  currency_cycles ==> gate_expose
  score_written --o gate_refactor
  stat_refactorAt --o gate_refactor
  record_peak --o gate_refactor
  score_complexity --o gate_reflect
  upgrade_shell --o gate_pipe
  score_written --o gate_pipe
  conv_pipe --o gate_pipe
  stat_pipeLimit --o gate_pipe
  upgrade_bin --o gate_bin
  upgrade_godconf --o gate_build
  upgrade_fader_TIME --o gate_build
  upgrade_fader_ENTROPY --o gate_build
  upgrade_fader_GRAVITY --o gate_build
  upgrade_memory --o gate_background
  gate_write --o gate_background
  gen_cpu --> pool_flops
  stat_cpuFlops -.-> gen_cpu
  gen_mining --> currency_cycles
  stat_mining -.-> gen_mining
  pool_flops -.-> gen_mining
  gen_clock --> currency_cycles
  stat_clock -.-> gen_clock
  gen_threads --> pool_flops
  stat_threadFlops -.-> gen_threads
  gen_processes --> tier_threads
  stat_processRate -.-> gen_processes
  tier_processes -.-> gen_processes
  gen_cores --> tier_processes
  stat_coreRate -.-> gen_cores
  tier_cores -.-> gen_cores
  pool_flops ==> gen_games
  gen_games --> currency_output
  stat_outputMult -.-> gen_games
  stat_memory -.-> gen_games
  stat_requirement -.-> gen_games
  gate_boot -.-> gen_games
  gate_background -.-> gen_games
  source_focus -.-> gen_games
  constant -.-> gen_games
  shared_TIME -.-> gen_games
  shared_ENTROPY -.-> gen_games
  shared_GRAVITY -.-> gen_games
  currency_output ==> conv_compiler
  conv_compiler --> currency_cycles
  stat_cyclesPerOutput -.-> conv_compiler
  currency_output ==> conv_bin
  conv_bin --> currency_material
  gate_bin -.-> conv_bin
  currency_output ==> conv_pipe
  conv_pipe --> source_flow
  gate_pipe -.-> conv_pipe
  stat_grant -.-> conv_pipe
  currency_cycles ==> conv_respec
  conv_respec --> shared_TIME
  conv_respec --> shared_ENTROPY
  conv_respec --> shared_GRAVITY
  gate_build -.-> conv_respec
  stat_recompile -.-> conv_respec
  score_complexity ==> reset_reflection
  reset_reflection --> currency_insight
  gate_reflect -.-> reset_reflection
  reset_reflection -.-> milestone_reflection_1
  milestone_reflection_1 -.-> reset_reflection
  reset_reflection -.-> milestone_reflection_2
  milestone_reflection_2 -.-> reset_reflection
  reset_reflection -.-> milestone_reflection_3
  reset_reflection -.-> milestone_reflection_4
  milestone_reflection_4 -.-> reset_reflection
  reset_reflection -.-> milestone_reflection_5
  score_written --o event_prayer
  event_prayer --> effect_blessing
  event_prayer --> currency_cycles
  event_prayer --> constant
  milestone_output -.-> record_peak
  reset_reflection -.-> record_peak
  score_complexity -.-> record_best
  stat_flops -.-> pool_flops
  pool_flops -.-> gen_games
  stat_memory -.-> pool_memory
  pool_memory -.-> gen_games
  milestone_reflection_3 --o auto_refactor
  gate_refactor -.-> auto_refactor
  milestone_reflection_5 --o auto_cron
  upgrade_cpu -.-> auto_cron
  upgrade_compiler -.-> auto_cron
  currency_cycles -.-> auto_cron
```

| Kind | Id | Name | What it is |
| --- | --- | --- | --- |
| currency | `currency:cycles` | Cycles | Stored compute, mined by the FLOPS nothing holds; spent on nearly everything. |
| currency | `currency:output` | Output | What each running game makes (lines, beats, ore…), in its own unit; it goes down its cable. |
| currency | `currency:material` | Material | A game’s output kept in the bin instead of compiled; builds parts and writes later games. |
| currency | `currency:insight` | Insight | Paid by a Reflection for the complexity reached; spent on God’s own constants. |
| score | `score:complexity` | God’s complexity | Every game’s output milestones this run, plus parts and pipes. |
| score | `score:written` | Games written | How many games are written this run. |
| score | `score:tests` | Passing tests | Achievements: each test that has ever passed adds 1% to cycles, for good. |
| source | `source:runTime` | Time this run | Seconds since the run began; a Reflection starts a new one. |
| source | `source:refactors` | Refactors | Times a game has been refactored this run. |
| source | `source:version` | Version | A game’s version; refactoring moves it up. |
| source | `source:ran` | Seconds run | How long a game has run this run. |
| source | `source:corrupted` | Corruption | Seconds left of garbage leaked in from a crashed pipe. |
| source | `source:focus` | Open game | The game on screen, while the window has focus. |
| source | `source:game-rate` | A game’s cycles per output | What one unit of a game’s output is worth, set by the game. |
| source | `source:flow` | Pipe flow | Cycles per second a piped game would have compiled. |
| source | `source:tierFlops` | A tier’s FLOPS | The FLOPS a universe of its tier asks for at minimum settings (D-042). |
| source | `source:installed` | What is installed | A universe’s constants as set: each level asks 10% more FLOPS. |
| source | `shared:TIME` | TIME | The build’s TIME: read by the games whose rules use it. |
| source | `shared:ENTROPY` | ENTROPY | The build’s ENTROPY: read by the games whose rules use it. |
| source | `shared:GRAVITY` | GRAVITY | The build’s GRAVITY: read by the games whose rules use it. |
| source | `tier:threads` | Threads running | How many threads run: those bought, and those the tier above made. |
| source | `tier:processes` | Processes running | How many processes run: those bought, and those the tier above made. |
| source | `tier:cores` | Cores running | How many cores run: those bought, and those the tier above made. |
| milestone | `milestone:output` | Output milestones | Rungs of each game’s output this run, ×5 apart; each adds a share of its tier’s complexity. |
| milestone | `milestone:tests` | Tests | The computer’s own tests and each game’s declared ones; once passed, kept forever. |
| stat | `stat:cycleMult` | Cycle multiplier | Every cycle the computer earns, mined and compiled. |
| stat | `stat:cpuFlops` | CPU FLOPS | What the CPU adds to the machine’s live capacity. |
| stat | `stat:threadRate` | FLOPS per thread | What one thread adds to the machine’s live capacity. |
| stat | `stat:threadFlops` | Thread FLOPS | What the running threads add together. |
| stat | `stat:processRate` | Threads per process | Threads one process spawns each second. |
| stat | `stat:coreRate` | Processes per core | Processes one core forks each second. |
| stat | `stat:flops` | FLOPS | The machine’s live capacity. A running universe holds its requirement; the rest mines cycles. |
| stat | `stat:mining` | Cycles per spare FLOP | What one FLOP nothing holds mines each second. |
| stat | `stat:requirement` | FLOPS requirement | What a universe holds while it runs: its tier’s base, and more for each level of its constants in use (turn them down to need less). |
| stat | `stat:clock` | Cycles per CLOCK press | What one press of the CLOCK key ticks by hand. |
| stat | `stat:cyclesPerOutput` | Cycles per output | Cycles compiled from one unit of a game’s output. |
| stat | `stat:memory` | Memory | How many games can run in the background. |
| stat | `stat:offlineCap` | Time away that counts | Seconds of time away the computer catches up on. |
| stat | `stat:recompile` | Recompile seconds | How long a recompile pauses the games after the build changes. |
| stat | `stat:pipeLimit` | Pipes at once | How many pipes the Bus carries. |
| stat | `stat:knowledge` | Knowledge | Refactors this run plus INTUITION; each point multiplies a game’s output. |
| stat | `stat:outputMult` | Output multiplier | Everything outside a game that multiplies its output: knowledge, corruption, and the Scheduler while it runs unopened. |
| stat | `stat:grant` | Pipe tuning | Levels a pipe’s flow tunes its target constant by, before the constant’s maximum (rounded down). |
| stat | `stat:refactorAt` | Refactor threshold | The complexity (in the game’s own unit) a game must reach before it can be refactored again. |
| purchasable | `upgrade:cpu` | Overclock CPU | Bought with cycles. |
| purchasable | `upgrade:compiler` | Compiler optimizations | Bought with cycles. |
| purchasable | `upgrade:memory` | Add memory | Bought with cycles. |
| purchasable | `upgrade:bin` | mkdir /bin | Bought with cycles. |
| purchasable | `upgrade:workbench` | Open the case | Bought with cycles. |
| purchasable | `upgrade:godconf` | Write /etc/god.conf | Bought with cycles. |
| purchasable | `upgrade:fader:TIME` | The TIME fader | Bought with cycles. |
| purchasable | `upgrade:fader:ENTROPY` | The ENTROPY fader | Bought with cycles. |
| purchasable | `upgrade:fader:GRAVITY` | The GRAVITY fader | Bought with cycles. |
| purchasable | `upgrade:profiler` | Install a profiler | Bought with cycles. |
| purchasable | `upgrade:shell` | Install /bin/sh | Bought with cycles. |
| purchasable | `machine:threads` | Threads | Bought with cycles. |
| purchasable | `machine:processes` | Processes | Bought with cycles. |
| purchasable | `machine:cores` | Cores | Bought with cycles. |
| purchasable | `part:toolchain` | Toolchain | Bought with cycles and material. |
| purchasable | `part:clock` | Clock | Bought with cycles and material. |
| purchasable | `part:bus` | Bus | Bought with cycles and material. |
| purchasable | `part:ram` | RAM | Bought with cycles and material. |
| purchasable | `part:cooling` | Cooling | Bought with cycles and material. |
| purchasable | `part:scheduler` | Scheduler | Bought with cycles and material. |
| purchasable | `meta:THINKING_SPEED` | THINKING_SPEED | Bought with insight. |
| purchasable | `meta:PARALLELISM` | PARALLELISM | Bought with insight. |
| purchasable | `meta:FORESIGHT` | FORESIGHT | Bought with insight. |
| purchasable | `meta:HABIT` | HABIT | Bought with insight. |
| purchasable | `meta:BLUEPRINTS` | BLUEPRINTS | Bought with insight. |
| purchasable | `meta:INTUITION` | INTUITION | Bought with insight. |
| purchasable | `constant` | A game’s constant | Bought with cycles. |
| gate | `gate:write` | Write a game | not written yet; God’s complexity; the older game is written; material from its bin; FLOPS |
| gate | `gate:boot` | Boot a game | written; room in FLOPS |
| gate | `gate:expose` | Expose a constant | run long enough, or grow enough; cycles |
| gate | `gate:refactor` | Refactor a game | written; the game’s complexity reaches its threshold |
| gate | `gate:reflect` | Reflect | God’s complexity reaches 400 |
| gate | `gate:pipe` | Pipe one game into another | /bin/sh is installed; two different games; both games are written; the target has no stdin yet; no loop; a free slot on the Bus |
| gate | `gate:bin` | Route a game to the bin | mkdir /bin is installed |
| gate | `gate:build` | Set a constant in god.conf | god.conf and its fader are installed |
| gate | `gate:background` | Run a game in the background | memory is installed; the game is written |
| generator | `gen:cpu` | CPU | Adds FLOPS to the machine’s capacity. |
| generator | `gen:mining` | Mining | Every FLOP no universe holds mines cycles, every second. |
| generator | `gen:clock` | CLOCK | Ticks cycles by hand, one press at a time. |
| generator | `gen:threads` | Threads | Each running thread adds FLOPS to the machine’s capacity. |
| generator | `gen:processes` | Processes | Each running process spawns threads every second. |
| generator | `gen:cores` | Cores | Each core forks processes every second. |
| generator | `gen:games` | Running games | Each game that is open, or running in the background in memory, makes output, holding its FLOPS requirement while it runs. |
| converter | `conv:compiler` | Compiler | Compiles output into cycles (the default cable). |
| converter | `conv:bin` | Bin | Keeps a game’s output as its material instead. |
| converter | `conv:pipe` | Pipe | Spends a game’s output tuning another game’s constant; a crash leaks corruption downstream. |
| converter | `conv:respec` | Recompile god.conf | Changing the build costs cycles and pauses the games while it recompiles. |
| reset | `reset:reflection` | Reflection | Resets the computer and pays insight for God’s complexity; every game keeps its own save, and installs and constants come back cheaper. |
| milestone | `milestone:reflection:1` | Reflection 1: the CPU remembers | The CPU keeps its overclock through a Reflection. |
| milestone | `milestone:reflection:2` | Reflection 2: the compiler remembers | Compiler optimizations survive a Reflection. |
| milestone | `milestone:reflection:3` | Reflection 3: refactor by itself | A cron job refactors any game that’s ready, unless it’s open. |
| milestone | `milestone:reflection:4` | Reflection 4: installs stay | Every install survives a Reflection. |
| milestone | `milestone:reflection:5` | Reflection 5: cron | A cron job buys CPU and compiler upgrades whenever they’re affordable. |
| effect | `effect:blessing` | A blessing | An answered prayer: ×3 cycles for a while. |
| event | `event:prayer` | Prayers | The inhabitants of a written game pray, or file a bug; answer for a reward. |
| record | `record:peak` | Best this run | The most complexity a game has reached since the last Reflection. |
| record | `record:best` | Best ever | The most complexity God has ever reached, across every run. Nothing clears it. |
| pool | `pool:flops` | FLOPS | The machine’s live capacity, held by the universes open or in the background, each its requirement. What nothing holds mines cycles. |
| pool | `pool:memory` | Memory | Shared among the games running in the background; each takes its own size. |
| automator | `auto:refactor` | cron: refactor | Refactors any game that’s ready, unless it’s the one on screen. |
| automator | `auto:cron` | cron: upgrade | Buys a CPU or compiler level whenever one is affordable. |
