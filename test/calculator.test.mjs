import test from 'node:test'; import assert from 'node:assert/strict';
import { calculateSplits } from '@/utils/calculator';
const people=[{id:'a',name:'A'},{id:'b',name:'B'}];
const items=[{id:'1',name:'Burger',price:20,quantity:1,assignedTo:['a']},{id:'2',name:'Salad',price:10,quantity:1,assignedTo:['b']}];
test('plain',()=>{const s=calculateSplits(items,people,3,6);assert.equal(s[0].total.toFixed(2),'26.00');});
test('item discount',()=>{const s=calculateSplits(items,people,0,0,[{id:'d',name:'Coupon',amount:5,isDiscount:true,itemId:'1'}]);assert.equal(s[0].total,15);assert.equal(s[1].total,10);});
test('person credit',()=>{const s=calculateSplits(items,people,0,0,[{id:'c',name:'Gift card',amount:10,isDiscount:true,personIds:['b']}]);assert.equal(s[1].total,0);assert.equal(s[0].total,20);});
test('shared discount',()=>{const s=calculateSplits(items,people,0,0,[{id:'x',name:'10% off',amount:3,isDiscount:true}]);assert.equal(s[0].total.toFixed(2),'18.00');});
