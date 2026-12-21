'use client';
import {genieLanguageOptions,genieLanguage,type GenieLanguage} from '../../../packages/guide/languages';
export default function GenieLanguageSelector({value,onChange,disabled=false}:{value:GenieLanguage;onChange:(value:GenieLanguage)=>void;disabled?:boolean}){
 return <label className="genie-language"><span>Reply language</span><select aria-label="Genie reply language" value={value} disabled={disabled} onChange={e=>onChange(genieLanguage(e.target.value))}>{genieLanguageOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
}
