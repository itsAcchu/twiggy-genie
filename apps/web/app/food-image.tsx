'use client';
import {useState} from 'react';
import images from './dish-photos.json';
type Photo={src:string;source:string;author:string;license:string};
export const dishBase=(name:string)=>name.replace(/ \((Regular|Large|Combo|Special)\)$/i,'').trim().toLowerCase();
export function dishPhoto(name:string){return (images as Record<string,Photo>)[dishBase(name)]}
export function FoodImage({name,className=''}:{name:string;className?:string}){
 const photo=dishPhoto(name),[failed,setFailed]=useState(false);
 return photo&&!failed?<img className={className} src={photo.src} loading="lazy" decoding="async" alt={'Illustrative photograph of '+name} onError={()=>setFailed(true)}/>:<span className={'food-image-placeholder '+className} aria-label={'Photo unavailable for '+name}>🍽<small>Photo unavailable</small></span>
}
