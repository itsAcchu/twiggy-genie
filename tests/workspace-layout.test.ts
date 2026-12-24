import {test} from 'node:test';
import assert from 'node:assert/strict';
import {showsLiveCart,workspaceClass} from '../apps/web/app/workspace-layout';
test('Live Cart is hidden on Preferences, MCP integration and Intelligence',()=>{
 for(const page of ['home','chat','orders','cart','group']){
  assert(showsLiveCart(page),page);assert(!workspaceClass(page,true).includes('commerce-shell'),page);
 }
 for(const page of ['profile','mcp','intelligence']){
  assert(!showsLiveCart(page),page);assert(workspaceClass(page,true).includes('commerce-shell'),page);
 }
});
test('Floating Genie is not duplicated on chat or settings pages',()=>{
 for(const page of ['chat','profile','mcp','intelligence'])assert(!workspaceClass(page,true).includes('with-floating-genie'),page);
 for(const page of ['home','orders','cart','group'])assert(workspaceClass(page,true).includes('with-floating-genie'),page);
 assert(!workspaceClass('home',false).includes('with-floating-genie'));
});
