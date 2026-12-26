// Romanize Hindi fallback text; retain Latin dish names, money and IDs.
const vowels:Record<string,string>={'अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऑ':'o','ऍ':'e','ऒ':'o','ऎ':'e'};
const marks:Record<string,string>={'ा':'aa','ि':'i','ी':'ee','ु':'u','ू':'oo','ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ॉ':'o','ॅ':'e','ॊ':'o','ॆ':'e'};
const consonants:Record<string,string>={'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'ny','ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n','प':'p','फ':'f','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v','श':'sh','ष':'sh','स':'s','ह':'h','ड़':'r','ढ़':'rh'};
export function romanHindi(text:string){const a=[...text.normalize('NFC')];let out='';for(let i=0;i<a.length;i++){const c=a[i],next=a[i+1];if(consonants[c]){out+=consonants[c];if(next==='़'){i++;if(marks[a[i+1]])out+=marks[a[++i]];else if(a[i+1]==='्')i++;else if(/[\u0900-\u097F]/u.test(a[i+1]??''))out+='a'}else if(marks[next])out+=marks[a[++i]];else if(next==='्')i++;else if(/[\u0900-\u097F]/u.test(next??''))out+='a';}else out+=vowels[c]??({'ं':'n','ँ':'n','ः':'h','।':'.','़':'','्':'','ऽ':'','॥':'.','०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'}[c]??c)}return out}
export function normalizeHinglishMessage(text:string){let t=text.trim();
 if(/^(?:do kar do|do bana do|2 kar do|quantity do kar do)[.!?]*$/i.test(t))return 'make it two';
 if(/^(?:kam spicy karo|kam teekha karo|thoda kam spicy)[.!?]*$/i.test(t))return 'make it less spicy';
 if(/^(?:mera order kahan hai|order kaha hai|order ka status)[.!?]*$/i.test(t))return 'Where is my order?';
 if(/^(?:mera usual|mera favorite|mera favourite)[.!?]*$/i.test(t))return 'my usual';
 if(/^(?:abhi kya khaun|abhi kya khau)[.!?]*$/i.test(t))return 'what should i eat now';
 if(/^(?:cart dikhao|mera cart dikhao)[.!?]*$/i.test(t))return 'show my cart';
 if(/^(?:kuch|koi) (?:spicy|teekha) (?:order karo|order kar do)$/i.test(t))return 'order something spicy';
 // Translate constraints without dropping any unrecognized modifiers.
 t=t.replace(/\b(\d[\d,]*)\s*(?:rupaye?|rupees?|rs)?\s*(?:ke andar|se kam|tak)\b/gi,'under ₹$1').replace(/\b(\d+)\s*minute[s]?\s*(?:mein|me)\b/gi,'in $1 minutes').replace(/\b(?:peanut[s]?|moongfali)\s*(?:nahi|mat|ke bina)\b/gi,'no peanuts').replace(/\b(?:main|mai)\s+(?:veg|vegetarian)\s+(?:hu|hoon)\b/gi,'I am vegetarian');
 return t.replace(/^kuch\s+(?:teekha|spicy)\s+order (?:karo|kar do)\b/i,'order something spicy').replace(/^(.+?)\s+order (?:karo|kar do)$/i,'order $1');
}
