/** Pure rotation geometry for single and multi-object transforms.
 * Coordinates are in the document's unzoomed canvas space.
 * Objects retain their own rotation, while their centers orbit the shared pivot.
 */
export function normalizeDegrees(value) {
  if (!Number.isFinite(value)) throw new TypeError('Angle must be finite');
  return ((value % 360) + 360) % 360;
}
export function snapDegrees(value, { enabled = false, step = 45 } = {}) {
  if (!Number.isFinite(value)) throw new TypeError('Angle must be finite');
  if (!enabled) return value;
  if (!Number.isFinite(step) || step <= 0 || step > 360) throw new RangeError('Invalid angle step');
  return Math.round(value / step) * step;
}
export function rotatePoint(point, pivot, degrees) {
  const radians = degrees * Math.PI / 180, c = Math.cos(radians), s = Math.sin(radians);
  const dx = point.x - pivot.x, dy = point.y - pivot.y;
  return { x: pivot.x + dx*c - dy*s, y: pivot.y + dx*s + dy*c };
}
export function boundsOfObjects(objects) {
  if (!Array.isArray(objects) || !objects.length) throw new RangeError('At least one object is required');
  const edges = objects.map(object => {
    const { x, y, width, height } = object;
    if (![x,y,width,height].every(Number.isFinite) || width < 0 || height < 0) throw new TypeError('Invalid object bounds');
    const center = {x:x+width/2,y:y+height/2};
    const corners = [{x,y},{x:x+width,y},{x:x+width,y:y+height},{x,y:y+height}].map(p=>rotatePoint(p,center,object.rotation??0));
    return [Math.min(...corners.map(p=>p.x)),Math.min(...corners.map(p=>p.y)),Math.max(...corners.map(p=>p.x)),Math.max(...corners.map(p=>p.y))];
  });
  const left = Math.min(...edges.map(e=>e[0])), top = Math.min(...edges.map(e=>e[1]));
  const right = Math.max(...edges.map(e=>e[2])), bottom = Math.max(...edges.map(e=>e[3]));
  return { x:left, y:top, width:right-left, height:bottom-top };
}
export function rotateObjects(objects, degrees, options = {}) {
  const delta = snapDegrees(degrees, options);
  const bounds = boundsOfObjects(objects);
  const pivot = options.pivot ?? {x:bounds.x+bounds.width/2, y:bounds.y+bounds.height/2};
  if (![pivot.x,pivot.y].every(Number.isFinite)) throw new TypeError('Invalid rotation pivot');
  return objects.map(object => {
    const center = {x:object.x+object.width/2,y:object.y+object.height/2};
    const rotated = rotatePoint(center,pivot,delta);
    return {...object,x:rotated.x-object.width/2,y:rotated.y-object.height/2,rotation:normalizeDegrees((object.rotation??0)+delta)};
  });
}
