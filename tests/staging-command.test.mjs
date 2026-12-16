import test from 'node:test';
import assert from 'node:assert/strict';
import command from '../staging-command.js';
test('workspace keeps only known module IDs and keeps a reachable shortcut',()=>{
 const ids=['air','sea','news','gaps','topics','quota'];
 assert.deepEqual(command.layout(null),{order:ids,off:[]});
 assert.deepEqual(command.layout({order:['sea','unknown','sea'],off:['quota','quota','bad']}),
   {order:['sea','air','news','gaps','topics','quota'],off:['quota']});
 assert.deepEqual(command.layout({order:123,off:ids}),{order:ids,off:[]});
});
