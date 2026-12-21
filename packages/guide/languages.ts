/** Shared allowlisted response language codes. The UI itself remains English. */
export const genieLanguages=['en','hi','kn','hinglish'] as const;
export type GenieLanguage=typeof genieLanguages[number];
export const genieLanguageOptions:ReadonlyArray<{value:GenieLanguage;label:string;name:string}>=[
 {value:'en',label:'English',name:'English'},
 {value:'hi',label:'हिन्दी (Hindi)',name:'Hindi'},
 {value:'kn',label:'ಕನ್ನಡ (Kannada)',name:'Kannada'},
 {value:'hinglish',label:'Hinglish (Roman Hindi)',name:'Hinglish in Latin script'}
];
export function genieLanguage(value:unknown):GenieLanguage{return genieLanguages.includes(value as GenieLanguage)?value as GenieLanguage:'en'}
