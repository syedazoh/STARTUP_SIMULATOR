import {nativeNotice} from '../../lib/native-session';
import SignupForm from './signup-form';
export default async function Signup({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 const params=await searchParams;
 return <section className="card"><h1>Create your Startup Simulator account</h1><p>This creates a new simulator account. If you already have a business, return to sign in with your original account.</p>{params.error&&<p role="alert" className="error">{nativeNotice(params.error)}</p>}<SignupForm/><a href="/login">Return to sign in</a></section>;
}
