# Records, groups and charts

[简体中文](../Records-and-Charts.md) · [User guide](README.md)

For an experiment with readings, choose Data (数据) on its card. For an existing dataset, open Data → Analysis, or click its name to edit the table. To use an Excel range or CSV, choose Data → Import data.

![Visualization workbench with axes, aggregation and error bar controls (demo data)](../wiki-analysis.png)

## Find data by project

The Data tab keeps your current project. Select an experiment to narrow both the dataset list and Saved results (已存结果). Use the IDs to tell experiments with the same name apart. In Saved results, search by result name or linked experiment.

For example, a comparison between projects A and B appears once under project B, marked Cross-project (跨项目). Opening it still shows both batches. Project filters affect which items appear in the list. The original data and saved statistics stay intact.

To find unlinked items or snapshots whose original experiment was removed, select All projects (全部项目) and All experiments (全部实验), then clear the search field.

## Filter and export records

When editing a number, Enter moves to the next row in the same column; Shift+Enter moves to the previous row according to the current sort and filters. Enter still inserts a newline in multiline text.

1. On the Data tab, choose an experiment and tap View summary (查看汇总, or 汇总 on narrow screens). When only a project is selected, use the separate project summary (汇总本项目) button. It includes the current account’s non-deleted project experiments, including archived ones; sample IDs from different batches are distinct. Saved results retain the project and member scope. To include all experiments in your account except those in the trash, choose All projects and then All experiments.
2. Search the data table or select a column and filter value. In Analysis or Samples, expand Filters and export. On mobile, Data table and Visual analysis are labelled Table and Analysis.
3. Single-experiment data defaults to completed records; reset filters and sorting to see drafts or skipped rounds. If a group is missing from a chart, select All under Compare groups.
4. Export CSV downloads the filtered records. To edit them independently, save the filtered result as a new dataset. Additional actions may be in the More menu.

## Record actual start/end and review duration

In Execution → Fill in record, select Complete and expand Actual start/end. Enter Beijing time. These times are optional; the submit time is not used as the actual time. Corrections may keep the original times or clear both with a reason. History remains available.

Open the experiment card → More → Experiment report to see Duration review and Planned vs actual. If the original start was 09:00, rescheduled to 09:30, actual work ran 09:35–10:00 and the record was submitted in the afternoon, the report shows a 35-minute start delay from the original plan, 25 actual minutes, effective start and first record time separately.

- Planned vs actual duration compares completed rounds from the current workflow with both actual timestamps. Rounds without timestamps still count toward completion. Total duration sums rounds, including parallel steps.
- Start deviation is actual minus original planned start. Duration difference is the sum of actual duration minus the corresponding planned duration; negative values indicate earlier starts or shorter duration.
- Rescheduled-round counts include active rounds whose effective start differs from the original plan, including incomplete rounds. The report uses the latest revision; submission times remain in history.

## Cross-batch review

In Experiments, select the project name, choose Compare batches (对比批次), check two batches, then choose Start comparison (开始对比). The first checked batch is the baseline. Change it with the Baseline (基准) selector at the bottom. Choose up to four batches, including archived experiments. Switch to All projects to include batches from another project.

Return to experiments (返回实验) restores the original project, filters and list position. Opening a comparison does not save it. If a batch is no longer available, return and select again.

1. You can also start from Experiment → More → Experiment report → Batch review (实验复盘). The current batch is the baseline. Add one to three comparison batches, for up to four total. Experiments with the same name have short identifiers. Removing a batch from comparison does not delete it.
2. Under Metric comparison, choose readings. Shared indicators are prioritized. Side-by-side comparison matches step name, round, metric name, unit, field type and group. Search by name, round or group.
3. Expand Step duration for planned duration, median actual duration and timed round count. Only completed rounds with actual start/end contribute to timing and delayed-start statistics. A dash means time is missing. Parallel work is summed separately.
4. In Anomalies and skipped rounds, inspect notes, reasons and versions. Only the latest state of valid rounds in the current workflow is shown, including flagged drafts. A round that is both anomalous and skipped counts in both overview counts but appears once in details.

For identical sample IDs within a group, first average repeat readings, then average samples equally. For sample 01 readings 10 and 14 and sample 02 reading 18, the review shows mean 15, n = 2 samples and 3 rows. Flagged completed readings are included; drafts and skipped readings are excluded. Missing values display as no matching reading; zero is valid. Ambiguous duplicate steps or field names are skipped with a count.

If a step was renamed, inspect the name verification section. Unverified historical names are excluded from cross-batch comparison.

Refresh to reread the review and update the report while keeping selected batches. Regular report export also verifies source changes. Export review downloads an Excel workbook with four sheets: batch overview, all comparable metrics, step durations, and anomalies/skips. Regular report export still includes only the current experiment; saved result snapshots remain unchanged.

## Save a comparison

1. Under Experiment report → Batch review, add batches and choose a metric. Click a bar or value to inspect source readings (below on mobile, to the right on desktop). Original record opens the corresponding round revision and correction reason.
2. When at least one comparison batch has a matching reading with the baseline, choose Save this comparison (保存本次对比). The name is generated automatically. A conclusion is optional. Only selected metrics, batches and included source rows are saved. If sources changed on another device, refresh and verify before saving; your note is retained.
3. Under Data → Saved results, open the comparison and inspect Included details or export Details CSV. The snapshot preserves sample IDs, readings and record revisions used at the time. An individual experiment report does not incorporate other batches' readings.
4. To reflect later changes, choose Recalculate with latest data, review the new result and save it separately. The original remains intact. A batch in the recycle bin does not erase its saved snapshot; restore it before recalculating.

Example: save the mean of 15 above. Correct sample 01's second reading from 14 to 20. Sample 01 now averages 15, sample 02 remains 18, and the live mean is 16.5. The saved comparison still shows 15.

## Put results in a report

1. In a chart, Save this result, select Add to experiment report and save. From the experiment card choose More → Experiment report → Generate editable copy.
2. Edit summary and discussion; Insert result appends another saved analysis. Save or use Ctrl+S/Command+S. Find it later under Data → Tables and documents → Documents.
3. To reuse structure, remove values you do not want to reuse, choose More → Save as template, then create a copy from My templates. Built-in weekly report and experiment plan structures are also available.
4. The editable copy does not change the original experiment, chart or fixed result. Download original files from the experiment report via Export and print → Report and originals ZIP.

## Organize data with formulas

1. Choose Data → Tables and documents → New workbook. To use a dataset, save it first and choose Open copy in workbook.
2. Enter Sample ID, Length [mm], Length [cm] in the first row. In row two enter A1, 25 and `=B2/10`, press Enter and save.
3. Choose Analyze for the entire sheet or select a continuous region including its header. Hidden rows are included. Generate and analyze saves calculated values as a new dataset; formulas remain in the workbook.
4. Reopen the workbook and use the history icon to restore a previous version. Recover a removed workbook from its recycle bin.

## Automatically turn records into a table

Record a numeric reading in Execution → Fill in record, set the round to Complete and save. Open View data or Data on the card. Each round contributes its latest record and completed numeric records generate chart suggestions. To edit notes, time or the whole round, choose Go to record, save, then refresh the data summary.

## Correct one reading from a chart

1. Select a data point or bar in Analysis, then Source. For a mean, inspect experiment, round, sample and replicate ID to identify the original value.
2. Choose Correct on the row, enter the new value and reason, then Save correction. This creates a new version of that round; Original record shows its history.
3. The chart recalculates using the original filters, groups and error-bar settings. If the corrected value no longer matches filters, the chart indicates that it was removed. Saved result snapshots and independent copies remain unchanged.

Only completed rounds of active experiments can be corrected this way. Refresh the source if it has already changed. If the correction was saved but the data did not refresh, reconnect and reload it instead of submitting again.

## Record several samples at once

1. In a new-experiment checklist, click the step duration → Add record field → Multi-sample reading (多样品读数), and enter a metric and unit, such as Length and mm.
2. In Execution → Fill in record, paste Excel's Group, Sample ID and Reading columns into the first cell, or enter rows individually on mobile. More can add replicate ID or observation time or remove a row. Up to 50 rows per round.
3. After saving, open Data → Samples for each ID's recent reading and round details. The next round or Run again reuses the sample list, without copying values. On desktop, paste a column of new readings.
4. Select a chart point and Source to inspect every contributing value. Original record shows revision history. Planned, observation, first entry and update times remain separate. Unspecified observation times stay blank.

## How to count repeated measurements

Assume group A has two samples: A01 measured 10 and 12; A02 measured 13. Use overall aggregation and group comparison.

- By row, all three readings have equal weight; mean ≈ 11.67.
- By sample, A01 has mean 11, A02 has value 13; equal sample weight gives n = 2, mean 12 and SEM 1. Repeat IDs distinguish readings, not samples.
- To examine changes within the same sample over time, record observation times and use them as the x-axis. Each time point is aggregated separately; missing observation times do not enter that chart.

## Practice a group bar chart

On desktop, focus chart type and use left/right arrows or Home/End to change chart type. On wide screens scroll down for results while settings remain visible.

Compare six example paper strip readings. Use Copy example data in the in-app Chinese guide, or copy the table including headers.

| Group | Length [mm] |
| --- | --- |
| A | 10 |
| A | 12 |
| A | 14 |
| B | 14 |
| B | 16 |
| B | 18 |

1. Under Data → Import data, paste the table, select First row as headers, preview and confirm import.
2. In Columns and associations (Settings on mobile), set Group to Group type, and Length to Numeric with unit mm. Name and save the dataset.
3. Open Visual analysis and select Bar. On mobile choose Adjust chart, then return to preview.
4. Set Statistical mode to Mean and x-axis to Overall aggregation. Choose Length as y-axis, Group as grouping and SD as error bars.
5. Select the bars to inspect results. A has mean 12 mm and B mean 16 mm. Both have three valid readings and sample SD of 2 mm.

## Choose a chart for the question

- For a metric over time, select Line and an appropriate time axis. Mean mode combines readings from each group at the same x value.
- For relationships between numeric columns, select Scatter and Raw values.
- Select up to eight groups in Batch group selection; both table filters and selected groups apply.

SD describes dispersion. SEM describes the precision of the estimated mean, computed as SD divided by the square root of n. In row mode, n is valid rows; in sample mode, n is samples. Selecting error bars from raw multi-sample values switches to sample means. Confirm independent replication before interpreting SEM. If n is below 2, the chart displays the mean without an error bar.

## Save and reuse

- Reopen charts via the New chart dropdown → Current dataset. Update chart replaces its configuration; Save as preserves the original.
- Reuse another dataset's configuration from the same dropdown. Confirm column names, types and units, fill missing columns, and save to this table. Changing units does not convert values.
- Charts save selected comparison groups, not temporary table filters. Save a cross-experiment summary as a dataset before saving its chart.

## Save results and attach them to a report

Save chart for a chart that follows new values. Save this result to freeze the current values and statistics after checking valid rows and calculation method. Add to experiment report includes it with the report; check the number of linked reports for cross-experiment data.

Under Data → Saved results, export details or add/remove a result from a report. Corrections to original readings do not modify previous snapshots. Save a new result when you need updated values.

[Create your first experiment](Getting-Started.md) · [Back to the user guide](README.md)
