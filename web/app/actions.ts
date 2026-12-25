"use server";
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {safeReturnTo,validEmail} from '../lib/login-flow';
import {ACCESS_COOKIE,backendUrl,accessOptions,nativeUser,refreshedCookie} from '../lib/native-session';
import {logoutSessions} from '../lib/logout-sessions';
function fields(form:FormData,page:string,next:string){const email=String(form.get('email')||'').trim().toLowerCase(),password=String(form.get('password')||'');if(!validEmail(email)||password.length<8||password.length>128)redirect(`${page}?error=input&next=${encodeURIComponent(next)}`);return {email,password}}
export async function login(form:FormData){
 const next=safeReturnTo(form.get('next')),credentials=fields(form,'/login',next);let response:Response;
 try{response=await fetch(`${backendUrl()}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},body:JSON.stringify(credentials),cache:'no-store',signal:AbortSignal.timeout(12000)})}catch{redirect(`/login?error=unavailable&next=${encodeURIComponent(next)}`)}
 if(!response.ok)redirect(`/login?error=${response.status===429?'rate':response.status>=500?'unavailable':'login'}&next=${encodeURIComponent(next)}`);
 const data=await response.json().catch(()=>null),refresh=refreshedCookie(response);if(!data||typeof data.access_token!=='string'||!refresh)redirect('/login?error=unavailable');
 const jar=await cookies();jar.set(ACCESS_COOKIE,data.access_token,accessOptions());jar.set(refresh.name,refresh.value,refresh.options);
 for(const cookie of jar.getAll())if(cookie.name.startsWith('sb-'))jar.delete(cookie.name);
 const me=await nativeUser(data.access_token).catch(()=>null);
 if(me&&me.email_verified===false)redirect(`/verify-email?status=pending&email=${encodeURIComponent(credentials.email)}`);
 redirect(next);
}
export async function signup(form:FormData){
 const credentials=fields(form,'/signup','/workspace');let response:Response;
 try{response=await fetch(`${backendUrl()}/api/auth/register`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials),cache:'no-store',signal:AbortSignal.timeout(12000)})}catch{redirect('/signup?error=unavailable')}
 if(!response.ok)redirect(`/signup?error=${response.status===409?'exists':response.status===429?'rate':response.status>=500?'unavailable':'input'}`);
 redirect(`/verify-email?status=pending&email=${encodeURIComponent(credentials.email)}`);
}
export async function resendVerification(emailInput:string):Promise<{ok:boolean;message:string;retryAfter?:number}>{
 const email=String(emailInput||'').trim().toLowerCase();
 if(!validEmail(email))return {ok:false,message:'Enter a valid email address first.'};
 let response:Response;
 try{response=await fetch(`${backendUrl()}/api/auth/resend-verification`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email}),cache:'no-store',signal:AbortSignal.timeout(12000)})}catch{return {ok:false,message:'Cannot reach the backend right now. Retry shortly.'}}
 const body=await response.json().catch(()=>null);
 if(response.status===429){const retryAfter=Number(response.headers.get('Retry-After')||60);return {ok:false,retryAfter,message:typeof body?.detail==='string'?body.detail:`Please wait ${retryAfter}s before resending.`}}
 if(!response.ok)return {ok:false,message:'Could not resend verification email. Retry shortly.'};
 if(body?.status==='delivery_blocked')return {ok:false,message:String(body.message||'Email delivery was blocked by Resend.')};
 return {ok:true,message:typeof body?.message==='string'?body.message:'Fresh 6-digit verification code sent. Check your inbox and spam folder.'};
}
export async function verifyEmailCode(emailInput:string,codeInput:string):Promise<{status:'success'|'expired'|'locked'|'invalid'|'error';message:string}>{
 const email=String(emailInput||'').trim().toLowerCase(),code=String(codeInput||'').replace(/\s+/g,'');
 if(!validEmail(email))return {status:'invalid',message:'Enter your account email address first.'};
 if(!/^\d{6}$/.test(code))return {status:'invalid',message:'Enter the 6-digit numeric verification code from your email.'};
 let response:Response;
 try{response=await fetch(`${backendUrl()}/api/auth/verify-email-code`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,code}),cache:'no-store',signal:AbortSignal.timeout(12000)})}catch{return {status:'error',message:'Cannot reach the backend right now. Retry shortly.'}}
 const body=await response.json().catch(()=>null);
 if(!response.ok)return {status:'invalid',message:'Verification code could not be validated. Check the digits and try again.'};
 if(body?.status==='success')return {status:'success',message:'Email verified. You can sign in now.'};
 if(body?.status==='expired')return {status:'expired',message:'This verification code expired. Request a new 6-digit code below.'};
 if(body?.status==='locked')return {status:'locked',message:'Too many incorrect attempts. Request a fresh 6-digit code below.'};
 return {status:'invalid',message:'Incorrect verification code. Check your inbox or request a fresh code.'};
}
export async function forgotPassword(emailInput:string):Promise<{ok:boolean;message:string;retryAfter?:number}>{
 const email=String(emailInput||'').trim().toLowerCase();
 if(!validEmail(email))return {ok:false,message:'Enter a valid account email address.'};
 let response:Response;
 try{response=await fetch(`${backendUrl()}/api/auth/forgot-password`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email}),cache:'no-store',signal:AbortSignal.timeout(12000)})}catch{return {ok:false,message:'Cannot reach the backend right now. Retry shortly.'}}
 const body=await response.json().catch(()=>null);
 if(response.status===429){const retryAfter=Number(response.headers.get('Retry-After')||60);return {ok:false,retryAfter,message:typeof body?.detail==='string'?body.detail:`Please wait ${retryAfter}s before requesting another code.`}}
 if(!response.ok)return {ok:false,message:'Could not send password reset code right now.'};
 if(body?.status==='delivery_blocked')return {ok:false,message:String(body.message||'Email delivery was blocked by Resend.')};
 return {ok:true,message:typeof body?.message==='string'?body.message:'If an account exists for this email, a 6-digit reset code has been sent.'};
}
export async function resetPassword(emailInput:string,codeInput:string,newPasswordInput:string):Promise<{status:'success'|'expired'|'locked'|'invalid'|'error';message:string}>{
 const email=String(emailInput||'').trim().toLowerCase(),code=String(codeInput||'').replace(/\s+/g,''),new_password=String(newPasswordInput||'');
 if(!validEmail(email))return {status:'invalid',message:'Enter a valid account email address.'};
 if(!/^\d{6}$/.test(code))return {status:'invalid',message:'Enter the 6-digit numeric reset code from your email.'};
 if(new_password.length<8||new_password.length>72)return {status:'invalid',message:'New password must be between 8 and 72 characters.'};
 let response:Response;
 try{response=await fetch(`${backendUrl()}/api/auth/reset-password`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,code,new_password}),cache:'no-store',signal:AbortSignal.timeout(12000)})}catch{return {status:'error',message:'Cannot reach the backend right now. Retry shortly.'}}
 const body=await response.json().catch(()=>null);
 if(!response.ok)return {status:'invalid',message:typeof body?.detail==='string'?body.detail:'Could not reset password. Check your code and new password.'};
 if(body?.status==='success')return {status:'success',message:'Password updated. You can now sign in with your new password.'};
 if(body?.status==='expired')return {status:'expired',message:'This reset code expired. Request a new 6-digit code.'};
 if(body?.status==='locked')return {status:'locked',message:'Too many incorrect code attempts. Request a fresh 6-digit reset code.'};
 return {status:'invalid',message:'Incorrect reset code. Double-check the 6 digits or request a new code.'};
}
export async function logout(){try{await logoutSessions()}catch{redirect('/workspace?error=logout')}redirect('/login')}
export async function linkAccount(){redirect('/login')}
