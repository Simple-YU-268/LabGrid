# Plan and reuse workflows

[简体中文](../Workflows.md) · [User guide](README.md)

Open Workflow (流程) from an experiment card. The default view is Checklist (清单). Use Flowchart (流程图) to inspect dependencies and Schedule (日程) to check times.

![Actual workflow editor with dependency graph and properties panel (demo data)](../wiki-workflow.png)

## Find a start time before creating an experiment

1. In New experiment or Run again, open Schedule preview and backward planning (排期预览与倒排). To start searching from a particular time, set Start time and leave Latest finish empty.
2. To finish before Friday 17:00, enter that deadline. Optionally set earliest attendance and latest departure; the current device remembers them per account.
3. Compare finish time, attendance sessions and overlap warnings. Select a suggestion to update the start time, and expand its schedule to check individual steps. Select the original time to revert.

Closing the preview does not clear the deadline. Click its summary to edit or clear it. New experiments, templates and repeat runs recheck the final schedule on creation; a violation keeps your input and highlights the deadline. The constraint applies only to branches active at creation.

The search checks up to seven days and shows up to three suggestions. If none is feasible, inspect fixed bookings and the deadline. Undecided conditional branches are not scheduled.

## Resolve creation conflicts

Submission rechecks all active experiments within the same account, regardless of project or calendar filters.

- **Exclusive-equipment overlap:** change the time. Check the conflicting booking, select a suggested time or More available times, and submit again.
- **Attendance-only overlap:** adjust the schedule or confirm that you can attend both. The system prompts again if another device changes the relevant schedule.

Existing experiments are not automatically rescheduled. Matching device names across accounts do not create shared bookings.

## Move a Gantt bar

Open Workflow → Schedule → Gantt. Switch between hour, day and week views. Drag the bar horizontally or use left/right arrows with the bar selected. Review the displacement and affected downstream steps before confirming. Click to enter an exact time; edit fixed appointments separately. A Gantt adjustment changes the workflow plan, including repeated rounds. To move one round, choose Postpone in Execution.

## Attendance, equipment and intervals

Expand Attendance and equipment from a step duration, or use a step's More settings in the workflow editor.

- Attendance defaults to the entire step. For long waits, choose five minutes at the start and end (under ten minutes means continuous attendance) or No attendance.
- An exclusive device is reserved for the entire step. Adjacent tasks may meet at the same time. Use consistent names; bookings are account-scoped.
- Allow postponement uses available gaps. Lock other rounds retains their times. Strict interval protects exact predecessor or repeat timing; unresolved conflicts are not partially saved.

## Step categories

The checklist recognizes common Chinese action words on the device as you enter or rename a step.

| Example input | Automatic category |
| --- | --- |
| 准备材料 / 创建批次 | Preparation |
| 核对编号 / 检查清单 | Check |
| 测量长度 / 批次启动 | Operation |
| 记录读数 / 填写表格 | Recording |
| 数据复核 / 二次检查 | Review |
| 实验记录归档 / 备份文件 | Archive |

A recognized name takes priority over fields. Unmatched names with record fields default to Recording; otherwise Operation. Click a category to override it; the override persists through renames, field edits, duplication and sorting. Choose Automatic to recalculate. Recording does not create a record field automatically.

After creation, change the saved category in Workflow → Step → More settings → Step type. Templates and repeat runs reuse the saved type.

## Adjust a checklist

Click a duration to expand wait time, duration, record fields and controls to move, duplicate or remove a step. Undo removal restores it. Expanding a different row preserves the inputs. On desktop, drag the row number or use Alt+Up/Down in the step name; Enter inserts a step. Long names wrap after editing. Check the estimated finish and shared reminder before starting.

## Arrange sequential steps

New sequential steps follow the final round of their predecessor. Edit start and per-round duration, then reorder steps with drag or arrows. Use Flowchart → More settings for fixed times, branches or parallel relationships. Under Record form add numeric fields with units, complete editing and wait for synchronization before changing devices. Preview dynamic changes before applying them; direct edits synchronize automatically.

## Arrange repeated measurements

Enable Repeat this step and set count and start interval, or expand Repeats and reminders in the new-experiment checklist. For example, a 10-minute step starting at 09:00, with three rounds and a 30-minute start interval, begins at 09:00, 09:30 and 10:00. Its next sequential step starts at 10:10.

The start interval is measured between starts, not between the end and next start. A shorter interval than duration creates overlap. To postpone only one round, choose Execution → Postpone → This round only and inspect the downstream timing.

## Branches and parallel steps

Select a step, then More settings → Step relationships.

| Arrangement | Relationship |
| --- | --- |
| Follow a path based on a check result | Conditional branch |
| Start separate work at the same time | Parallel tasks |
| Wait for several prerequisites | Join |

Undecided paths are not scheduled. In Execution, inspect Pending decision and enter the result. Use Trial run to test a path in an independent copy.

## Reuse actual durations and appointments

Choose Run again next to Duration review (or Experiment overview) in the report. Confirm the new experiment name and start time. Cancel returns to the original report.

By default the repeat run retains planned durations. Expand median durations and check the number of rounds before enabling Use actual duration. Medians are based on completed rounds with actual start and end times from the selected experiment's current workflow, rounded to minutes. Fixed appointments, strict intervals, locked other rounds, zero-duration nodes, and durations exceeding repeat intervals are not automatically changed.

Fixed appointments shift with the new start by default; expand the individual selection to preserve selected original times. Preview attendance and equipment conflicts. Touching or overlapping attendance periods count as one session; equipment-only reservation does not add an attendance session. Temporary postponements, execution states, readings and decisions are not copied.

## Save a template or replace the draft

- Save via Workflow → Templates → Save as template. Duplicate names get a suffix. Branch rules are reused but decisions are made anew.
- In New experiment → Reuse workflow, search the current project's recent experiments and templates by name or batch number. All sources keeps the search term and includes other projects without changing the destination.
- Choose Change workflow → Add manually to resume your checklist. If the source changed, reopen New experiment to confirm the latest configuration.
- Selecting a template in the workflow library loads it. Undo a mistaken selection. Replace with a blank workflow only after confirming; the start time and shared reminder remain. Save the old workflow as a template first if needed.
- Run again from the card retains groups, workflow, fields, reminders and chart configurations, while original readings, attachments, logs and decisions stay with the original experiment.

[Calendar and reminders](Calendar-and-Reminders.md) · [Back to the user guide](README.md)
