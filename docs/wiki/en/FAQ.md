# FAQ and data recovery

[简体中文](../FAQ.md) · [User guide](README.md)

If a change is missing on another device, keep the current page open and check the account, project filters and synchronization state. Do not clear browser data while changes are unsynchronized.

## How do I reduce motion?

Enable Reduce Motion or turn off system animations in your device accessibility settings. Page transitions, calendars, charts, dialogs and step ordering follow the browser setting. Some browsers expand steps directly; functionality is unchanged.

## Why can't I find my experiment?

Clear the Experiments search and check project and state filters. Paused, ended and archived experiments are removed from pending tasks and calendar subscriptions. To continue, choose More → Resume on the card.

Each account has a separate workspace. Setting a person as responsible only displays a name; it does not grant another account access.

## What if my phone does not get step notifications?

Launch from the Home Screen, check Experiment steps under Device push, and send a test notification. If it fails, check system permissions, Focus mode and server connectivity. Delivery may be delayed even after the push service accepts the request.

If the test succeeds, check that the round is pending, has a reminder and its reminder time is later than push activation. Expired notifications may be skipped after a long disconnection. For an old notification, sign in with the original account and verify that the experiment and step are still active. See [calendar and reminders](Calendar-and-Reminders.md).

## Why is there no chart after saving?

- Write log creates a text log. To plot automatically, add numeric or multi-sample fields to the step and record numerical values from Execution.
- The single-experiment view defaults to completed records. Refresh the aggregate, expand Filters and export and reset filters and sorting. Select All under Compare groups.
- If a mean has no error bar, check at least two valid data points for that group and x-axis value, taking the statistical unit into account. See the [group chart exercise](Records-and-Charts.md#practice-a-group-bar-chart).

## How do I correct or restore a reading?

1. In Execution, select the experiment and filter Processed tasks, then open the round. Check the unit, enter the corrected value and reason, and save.
2. To restore a previous value, open More → Version history → All versions of the task. Compare versions, choose Restore on the appropriate version, give a reason and confirm. Restoration creates a new version and preserves history.

Removed steps and changed field definitions do not erase historical records. Check the original field and unit before recording a correction.

## Where do removed items go?

| Item | Recovery |
| --- | --- |
| Step just removed from a new checklist | Undo removal in that dialog |
| Experiment or attachment | Experiments → Recycle bin |
| Dataset | Data → Recycle bin |
| Mistaken dataset edit | Open dataset → Version history → View |
| Previous workflow or template | Experiment card → More → Version history → Workflow, template and batch versions |

Restore the experiment before its attachment if both are removed. Permanently deleted attachments cannot be restored from the recycle bin.

## How do I work offline?

1. While online on your own device, open Execution → Offline records → Enable for the first time, set a separate local passphrase that cannot be recovered, select active experiments and save them locally. Confirm the copy is saved and the offline page is ready before disconnecting.
2. While offline, open offline records, unlock with account name and local passphrase, fill in the record and save to the local queue. For a completed round, optionally expand Actual start/end and enter both times in Beijing time; both may be left blank.
3. Reconnect, open and unlock the page, and keep it in the foreground until the queue is empty. If a conflict occurs, inspect it and export the local content before comparing versions.

Corrections carry the original times. To exclude the round from duration statistics, clear its actual start/end, provide a reason and save. After synchronization, inspect Experiment report → Duration review. On-site entry time and actual start/end are stored separately.

## How do I export a report or attachment?

Wait for synchronization, locate the experiment and choose More → Experiment report → Export and print.

- Print or save as PDF, optionally including photos.
- Download Excel, Markdown or field CSV. Choose Report and original files ZIP for the report, tables and non-deleted original attachments.
- For a single attachment, choose More → Attachments and download the file.

Reports use the latest record for each round. Ask the server administrator for a full historical backup.

## Why do six readings represent five samples?

Within one experiment and group, repeated sample identifiers count as one sample. Inspect identifiers under Samples. Blank readings do not contribute and zero is retained. A new round with identifiers but no readings is expected: sample lists do not copy previous values.

[Back to the user guide](README.md)
