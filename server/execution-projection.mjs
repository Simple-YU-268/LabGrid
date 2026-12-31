// Latest-per-task SQL projection shared by datasets, charts and immutable results.
export function executionRows(db,account,run,projectName){
 // Retain the existing query and index paths. Latest version is not
 // necessarily the largest row ID or timestamp.
 const query=db.prepare(`SELECT e.*,r.name,r.project,first.stamp AS entered,
  json_extract(first.snapshot,'$.captured') AS captured
  FROM lab_execution e JOIN lab_experiments r ON r.id=e.experiment
  JOIN lab_execution first ON first.experiment=e.experiment AND first.task=e.task AND first.version=(
   SELECT min(v.version) FROM lab_execution v WHERE v.experiment=e.experiment AND v.task=e.task)
  WHERE r.account=? AND r.deleted IS NULL AND (?='' OR r.id=?) AND (? IS NULL OR r.project=?) AND e.task<>''
  AND e.version=(SELECT max(v.version) FROM lab_execution v WHERE v.experiment=e.experiment AND v.task=e.task)
  ORDER BY e.id`);
 return query.iterate(account,run,run,projectName,projectName)
}
