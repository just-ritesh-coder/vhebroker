export function loadCreatedTargetId(load) {
  const id = load?._id || load?.id;
  return id === undefined || id === null || id === '' ? '' : String(id);
}
