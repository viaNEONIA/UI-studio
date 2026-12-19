import test from 'node:test';
import assert from 'node:assert/strict';
import {sourcePathBounds,nativeDisplacement,hitSourcePaths} from '../src/pdf-source-editor-geometry.mjs';
test('native bounds and screen-right/down displacement respect crop, page rotation and UserUnit',()=>{
 const bounds=[30,20,50,40];
 for(const [m,box,delta] of [
  [[1,0,0,-1,-10,190],[20,150,40,170],{dx:20,dy:-10}],
  [[0,1,1,0,-10,-10],[10,20,30,40],{dx:10,dy:20}],
  [[-1,0,0,1,290,-10],[240,10,260,30],{dx:-20,dy:10}],
  [[0,-1,-1,0,190,290],[150,240,170,260],{dx:-10,dy:-20}],
  [[2,0,0,-2,-20,380],[40,300,80,340],{dx:10,dy:-5}]
 ]){
  assert.deepEqual(sourcePathBounds(bounds,m),box);assert.deepEqual(nativeDisplacement(m,20,10),delta);
 }
 assert.throws(()=>nativeDisplacement([0,0,0,0,0,0],1,1),/無効/);
});
test('coarse hit returns all overlapping paths rather than inferring visible order',()=>{
 const paths=[{id:'a',viewBounds:[10,10,30,30]},{id:'b',viewBounds:[20,20,40,40]},{id:'c',viewBounds:[50,50,50,65]}];
 assert.deepEqual(hitSourcePaths(paths,25,25,2).map(p=>p.id),['a','b']);
 assert.deepEqual(hitSourcePaths(paths,52,60,2).map(p=>p.id),['c']);
 assert.deepEqual(hitSourcePaths(paths,80,80,2),[]);
});
