// Shared validation for the browser and server. Do not trim or normalize passwords.
export function passwordChecks(password:string,email=''){
 const local=email.toLowerCase().split('@')[0];
 return [
  {label:'At least 15 characters (maximum 128)',ok:password.length>=15&&password.length<=128},
  {label:'Avoid common passwords; use at least 8 distinct characters',ok:new Set(password.toLowerCase()).size>=8&&!/(abcdefgh|87654321|zyxwvuts)/i.test(password)&&!/^(.)\1+$/.test(password)&&!/(password|qwerty|12345678|letmein|administrator|iloveyou)/i.test(password)},
  {label:'Does not contain your email username',ok:local.length<4||!password.toLowerCase().includes(local)}
 ];
}
export const strongPassword=(password:string,email='')=>passwordChecks(password,email).every(c=>c.ok);
