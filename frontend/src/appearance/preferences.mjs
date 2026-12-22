export const DEFAULT_APPEARANCE = {preset:'glass',mode:'dark',motion:true,palette:'autosim'};
export const PRESETS = [
 {id:'glass',name:'Executive Glass',description:'Frosted glassmorphism, warm sunset highlights, crisp hairline rims.'},
 {id:'water',name:'Pearl Water',description:'Gentle highlights and flowing luminous surfaces.'},
 {id:'monolith',name:'Monolith',description:'Crisp architectural surfaces without blur.'},
];
export function normalizeAppearance(value){return {preset:PRESETS.some(p=>p.id===value?.preset)?value.preset:'glass',mode:['light','dark','system'].includes(value?.mode)?value.mode:'dark',motion:typeof value?.motion==='boolean'?value.motion:true,palette:['autosim','studio','emerald','champagne','lavender'].includes(value?.palette)?value.palette:'autosim'}}
export function resolveTheme(mode,dark){return mode==='system'?(dark?'dark':'light'):mode}
