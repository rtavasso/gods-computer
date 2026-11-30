# The economy map

Generated from `src/core/economy/defs.ts` by `npm run economy`. Don’t edit by hand: a unit test fails when this file is out of date.

Arrows: `-->` makes, `==>` pays or takes, `-.->` reads (a number is worked out from it), `--o` opens (it must hold first).
Shapes: stadium currency, double box score, box stat, parallelogram purchasable, diamond gate, circle generator, cylinder converter, hexagon reset, flag a game’s own fact.

```mermaid
flowchart LR
  subgraph g0["Currencies and scores"]
    currency_cycles(["Cycles"])
    currency_output(["Output"])
    currency_material(["Material"])
    currency_insight(["Insight"])
    score_complexity[["God’s complexity"]]
    score_written[["Games written"]]
  end
  subgraph g1["Flows"]
    gen_cpu(("CPU"))
    gen_games(("Running games"))
    conv_compiler[("Compiler")]
    conv_bin[("Bin")]
    conv_pipe[("Pipe")]
    conv_respec[("Recompile god.conf")]
    reset_reflection{{"Reflection"}}
  end
  subgraph g2["Stats"]
    stat_cycleMult["Cycle multiplier"]
    stat_cpuRate["CPU cycles/s"]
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
    upgrade_bin[/"mkdir /bin"/]
    upgrade_workbench[/"Open the case"/]
    upgrade_godconf[/"Write /etc/god.conf"/]
    upgrade_fader_TIME[/"The TIME fader"/]
    upgrade_fader_ENTROPY[/"The ENTROPY fader"/]
    upgrade_fader_GRAVITY[/"The GRAVITY fader"/]
    upgrade_profiler[/"Install a profiler"/]
    upgrade_shell[/"Install /bin/sh"/]
  end
  subgraph g4["Parts"]
    part_toolchain[/"Toolchain"/]
    part_clock[/"Clock"/]
    part_bus[/"Bus"/]
    part_ram[/"RAM"/]
    part_cooling[/"Cooling"/]
    part_scheduler[/"Scheduler"/]
  end
  subgraph g5["God’s constants"]
    meta_THINKING_SPEED[/"THINKING_SPEED"/]
    meta_PARALLELISM[/"PARALLELISM"/]
    meta_FORESIGHT[/"FORESIGHT"/]
    meta_HABIT[/"HABIT"/]
    meta_BLUEPRINTS[/"BLUEPRINTS"/]
    meta_INTUITION[/"INTUITION"/]
  end
  subgraph g6["Each game"]
    source_peak>"A game’s best complexity"]
    source_refactors>"Refactors"]
    source_version>"Version"]
    source_ran>"Seconds run"]
    source_corrupted>"Corruption"]
    source_focus>"Open game"]
    source_game_rate>"A game’s cycles per output"]
    source_flow>"Pipe flow"]
    shared_TIME>"TIME"]
    shared_ENTROPY>"ENTROPY"]
    shared_GRAVITY>"GRAVITY"]
    constant[/"A game’s constant"/]
    background[/"Run in the background"/]
  end
  subgraph g7["Gates"]
    gate_write{"Write a game"}
    gate_expose{"Expose a constant"}
    gate_refactor{"Refactor a game"}
    gate_reflect{"Reflect"}
    gate_pipe{"Pipe one game into another"}
    gate_bin{"Route a game to the bin"}
    gate_build{"Set a constant in god.conf"}
  end
  source_peak -.-> score_complexity
  part_toolchain -.-> score_complexity
  part_clock -.-> score_complexity
  part_bus -.-> score_complexity
  part_ram -.-> score_complexity
  part_cooling -.-> score_complexity
  part_scheduler -.-> score_complexity
  conv_pipe -.-> score_complexity
  gate_write -.-> score_written
  gate_refactor -.-> source_refactors
  gate_refactor -.-> source_version
  gen_games -.-> source_ran
  conv_pipe -.-> source_corrupted
  gen_games -.-> source_flow
  stat_cyclesPerOutput -.-> source_flow
  conv_respec -.-> shared_TIME
  conv_respec -.-> shared_ENTROPY
  conv_respec -.-> shared_GRAVITY
  meta_THINKING_SPEED -.-> stat_cycleMult
  part_clock -.-> stat_cycleMult
  upgrade_cpu -.-> stat_cpuRate
  stat_cycleMult -.-> stat_cpuRate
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
  upgrade_workbench --o part_toolchain
  score_written --o part_toolchain
  source_peak --o part_toolchain
  currency_cycles ==> part_toolchain
  currency_material ==> part_toolchain
  upgrade_workbench --o part_clock
  score_written --o part_clock
  source_peak --o part_clock
  currency_cycles ==> part_clock
  currency_material ==> part_clock
  upgrade_workbench --o part_bus
  score_written --o part_bus
  source_peak --o part_bus
  currency_cycles ==> part_bus
  currency_material ==> part_bus
  upgrade_workbench --o part_ram
  score_written --o part_ram
  source_peak --o part_ram
  currency_cycles ==> part_ram
  currency_material ==> part_ram
  upgrade_workbench --o part_cooling
  score_written --o part_cooling
  source_peak --o part_cooling
  currency_cycles ==> part_cooling
  currency_material ==> part_cooling
  upgrade_workbench --o part_scheduler
  score_written --o part_scheduler
  source_peak --o part_scheduler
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
  currency_cycles ==> constant
  part_toolchain -.-> constant
  gate_write --o background
  currency_cycles ==> background
  score_written --o gate_write
  score_complexity --o gate_write
  currency_material --o gate_write
  currency_cycles --o gate_write
  currency_cycles ==> gate_write
  currency_material ==> gate_write
  source_ran --o gate_expose
  source_peak --o gate_expose
  currency_cycles --o gate_expose
  currency_cycles ==> gate_expose
  score_written --o gate_refactor
  stat_refactorAt --o gate_refactor
  source_peak --o gate_refactor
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
  gen_cpu --> currency_cycles
  stat_cpuRate -.-> gen_cpu
  gen_games --> currency_output
  stat_outputMult -.-> gen_games
  stat_memory -.-> gen_games
  background -.-> gen_games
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
```

| Kind | Id | Name | What it is |
| --- | --- | --- | --- |
| currency | `currency:cycles` | Cycles | What the computer runs on and spends on nearly everything. |
| currency | `currency:output` | Output | What each running game makes (lines, beats, ore…), in its own unit; it goes down its cable. |
| currency | `currency:material` | Material | A game’s output kept in the bin instead of compiled; builds parts and writes later games. |
| currency | `currency:insight` | Insight | Paid by a Reflection for the complexity reached; spent on God’s own constants. |
| score | `score:complexity` | God’s complexity | Every game’s best complexity this run, plus parts and pipes. |
| score | `score:written` | Games written | How many games are written this run. |
| source | `source:peak` | A game’s best complexity | The best a game has reached this run, scaled to God’s complexity. |
| source | `source:refactors` | Refactors | Times a game has been refactored this run. |
| source | `source:version` | Version | A game’s version; refactoring moves it up. |
| source | `source:ran` | Seconds run | How long a game has run this run. |
| source | `source:corrupted` | Corruption | Seconds left of garbage leaked in from a crashed pipe. |
| source | `source:focus` | Open game | The game on screen, while the window has focus. |
| source | `source:game-rate` | A game’s cycles per output | What one unit of a game’s output is worth, set by the game. |
| source | `source:flow` | Pipe flow | Cycles per second a piped game would have compiled. |
| source | `shared:TIME` | TIME | The build’s TIME: read by the games whose rules use it. |
| source | `shared:ENTROPY` | ENTROPY | The build’s ENTROPY: read by the games whose rules use it. |
| source | `shared:GRAVITY` | GRAVITY | The build’s GRAVITY: read by the games whose rules use it. |
| stat | `stat:cycleMult` | Cycle multiplier | Every cycle the computer earns, from the CPU and compiled. |
| stat | `stat:cpuRate` | CPU cycles/s | What the CPU earns each second, whatever else is running. |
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
| purchasable | `upgrade:bin` | mkdir /bin | Bought with cycles. |
| purchasable | `upgrade:workbench` | Open the case | Bought with cycles. |
| purchasable | `upgrade:godconf` | Write /etc/god.conf | Bought with cycles. |
| purchasable | `upgrade:fader:TIME` | The TIME fader | Bought with cycles. |
| purchasable | `upgrade:fader:ENTROPY` | The ENTROPY fader | Bought with cycles. |
| purchasable | `upgrade:fader:GRAVITY` | The GRAVITY fader | Bought with cycles. |
| purchasable | `upgrade:profiler` | Install a profiler | Bought with cycles. |
| purchasable | `upgrade:shell` | Install /bin/sh | Bought with cycles. |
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
| purchasable | `background` | Run in the background | Bought with cycles. |
| gate | `gate:write` | Write a game | not written yet; God’s complexity; the older game is written; material from its bin; cycles |
| gate | `gate:expose` | Expose a constant | run long enough, or grow enough; cycles |
| gate | `gate:refactor` | Refactor a game | written; the game’s complexity reaches its threshold |
| gate | `gate:reflect` | Reflect | God’s complexity reaches 400 |
| gate | `gate:pipe` | Pipe one game into another | /bin/sh is installed; two different games; both games are written; the target has no stdin yet; no loop; a free slot on the Bus |
| gate | `gate:bin` | Route a game to the bin | mkdir /bin is installed |
| gate | `gate:build` | Set a constant in god.conf | god.conf and its fader are installed |
| generator | `gen:cpu` | CPU | Earns cycles every second, whatever is running. |
| generator | `gen:games` | Running games | Each game that is open, or running in the background in memory, makes output. |
| converter | `conv:compiler` | Compiler | Compiles output into cycles (the default cable). |
| converter | `conv:bin` | Bin | Keeps a game’s output as its material instead. |
| converter | `conv:pipe` | Pipe | Spends a game’s output tuning another game’s constant; a crash leaks corruption downstream. |
| converter | `conv:respec` | Recompile god.conf | Changing the build costs cycles and pauses the games while it recompiles. |
| reset | `reset:reflection` | Reflection | Resets the run and pays insight for God’s complexity; installs and constants come back cheaper. |
