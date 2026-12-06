import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences} from '../src/canvasPreferences.js';
test('canvas preferences restore both native settings and tolerate unavailable or malformed storage',()=>{
 assert.deepEqual(readPreferences({getItem:()=>'{"dockPosition":"right","isDarkMode":true}'},false),{dockPosition:'right',isDarkMode:true});
 for(const value of ['broken','null','{"dockPosition":"outside","isDarkMode":"false"}']) {
  assert.deepEqual(readPreferences({getItem:()=>value},false),{dockPosition:'bottom',isDarkMode:false});
 }
 assert.deepEqual(readPreferences({getItem:()=>{throw Error('blocked');}},true),{dockPosition:'bottom',isDarkMode:true});
});
