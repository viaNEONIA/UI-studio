import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDegrees,snapDegrees,rotatePoint,rotateObjects} from '../src/shape-rotation.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} !== ${b}`);
test('normalizes negative and overflow angles',()=>{assert.equal(normalizeDegrees(-90),270);assert.equal(normalizeDegrees(450),90)});
test('snaps angle only when enabled',()=>{assert.equal(snapDegrees(62),62);assert.equal(snapDegrees(62,{enabled:true,step:45}),45);assert.equal(snapDegrees(62,{enabled:true,step:15}),60)});
test('rotates point around shared pivot',()=>{const p=rotatePoint({x:10,y:0},{x:0,y:0},90);near(p.x,0);near(p.y,10)});
test('rotates one shape in place around its center',()=>{const [s]=rotateObjects([{id:'a',x:10,y:20,width:40,height:20}],90);near(s.x,10);near(s.y,20);assert.equal(s.rotation,90)});
test('rotates multiple shapes together preserving distance',()=>{const result=rotateObjects([{id:'a',x:0,y:0,width:10,height:10},{id:'b',x:20,y:0,width:10,height:10}],90);near(result[0].x,10);near(result[0].y,-10);near(result[1].x,10);near(result[1].y,10);assert.equal(result[0].rotation,90);assert.equal(result[1].rotation,90)});
test('does not mutate input objects',()=>{const original=[{id:'a',x:0,y:0,width:10,height:10}];rotateObjects(original,45);assert.equal(original[0].rotation,undefined)});
test('rejects invalid steps and bounds',()=>{assert.throws(()=>snapDegrees(20,{enabled:true,step:0}));assert.throws(()=>rotateObjects([],45))});

test('rotation by 360 degrees preserves position and orientation',()=>{const source=[{id:'a',x:4,y:8,width:12,height:16,rotation:25},{id:'b',x:40,y:50,width:10,height:20,rotation:90}];const result=rotateObjects(source,360);for(let i=0;i<source.length;i++){near(result[i].x,source[i].x);near(result[i].y,source[i].y);assert.equal(result[i].rotation,source[i].rotation)}});
test('four quarter turns return multi-selection to original layout',()=>{const source=[{id:'a',x:0,y:0,width:10,height:20},{id:'b',x:40,y:10,width:15,height:10}];let result=source;for(let i=0;i<4;i++)result=rotateObjects(result,90);for(let i=0;i<source.length;i++){near(result[i].x,source[i].x);near(result[i].y,source[i].y);assert.equal(result[i].rotation,0)}});
test('rotation with explicit pivot preserves distance from pivot',()=>{const source=[{id:'a',x:20,y:30,width:10,height:10}];const [result]=rotateObjects(source,-45,{pivot:{x:0,y:0}});near(Math.hypot(result.x+5,result.y+5),Math.hypot(25,35));assert.equal(result.rotation,315)});
test('angle snapping preserves relative positions of group members',()=>{const source=[{id:'a',x:0,y:0,width:10,height:10},{id:'b',x:30,y:40,width:10,height:10}];const result=rotateObjects(source,52,{enabled:true,step:45});near(Math.hypot(result[1].x-result[0].x,result[1].y-result[0].y),50);assert.equal(result[0].rotation,45)});

test('bounds account for pre-rotated rectangular shape',()=>{const result=rotateObjects([{id:'a',x:0,y:0,width:40,height:10,rotation:90},{id:'b',x:60,y:0,width:10,height:10}],180);assert.equal(result[0].rotation,270);assert.equal(result[1].rotation,180);near((result[1].x+result[1].width/2)-(result[0].x+result[0].width/2),-45)});
