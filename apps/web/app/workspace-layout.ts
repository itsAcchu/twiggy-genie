// Only non-commerce settings screens use the full-width, cart-free shell.
export function showsLiveCart(tab:string):boolean{
 return tab!=='profile'&&tab!=='mcp'&&tab!=='intelligence';
}
export function workspaceClass(tab:string,hasProfile:boolean):string{
 const cart=showsLiveCart(tab);
 return 'shell'+(cart?'':' commerce-shell')+(hasProfile&&cart&&tab!=='chat'?' with-floating-genie':'');
}
