import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,sendPasswordResetEmail,updateProfile,signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
const c=window.QUIBO_FIREBASE_CONFIG||{}; const msg=s=>{const e=document.getElementById("authMessage");if(e)e.textContent=s||"";};
const ready=c.apiKey&&!c.apiKey.startsWith("PASTE_")&&c.projectId&&c.projectId!=="YOUR_PROJECT_ID"&&c.appId&&!c.appId.startsWith("PASTE_");
document.body.classList.add("auth-locked");
if(!ready){msg("Setup required: add your Firebase Web App config in quibo.html, then reload.");window.dispatchEvent(new Event("quibo-auth-ready"));}
else {
 const auth=getAuth(initializeApp(c)), provider=new GoogleAuthProvider(); let mode="login";
 const name=document.getElementById("authName"), submit=document.getElementById("authSubmit"), form=document.getElementById("authForm");
 function setMode(m){mode=m;document.getElementById("loginTab").classList.toggle("active",m==="login");document.getElementById("signupTab").classList.toggle("active",m==="signup");name.style.display=m==="signup"?"block":"none";submit.textContent=m==="signup"?"Create account":"Login";document.getElementById("forgotAuthBtn").style.display=m==="login"?"block":"none";msg("");}
 document.getElementById("loginTab").onclick=()=>setMode("login");document.getElementById("signupTab").onclick=()=>setMode("signup");
 form.onsubmit=async e=>{e.preventDefault();msg("");submit.disabled=true;try{const email=document.getElementById("authEmail").value.trim(),password=document.getElementById("authPassword").value;if(mode==="signup"){const cr=await createUserWithEmailAndPassword(auth,email,password);if(name.value.trim())await updateProfile(cr.user,{displayName:name.value.trim()});}else await signInWithEmailAndPassword(auth,email,password);}catch(e){msg(friendly(e));}finally{submit.disabled=false;}};
 document.getElementById("googleAuthBtn").onclick=async()=>{try{await signInWithPopup(auth,provider);}catch(e){msg(friendly(e));}};
 document.getElementById("forgotAuthBtn").onclick=async()=>{const email=document.getElementById("authEmail").value.trim();if(!email){msg("Pehle email address enter karo.");return;}try{await sendPasswordResetEmail(auth,email);msg("Password reset link email par bhej diya gaya hai.");}catch(e){msg(friendly(e));}};
 document.getElementById("signOutBtn").onclick=async()=>{await signOut(auth);location.reload();};
 window.QUIBO_GET_ID_TOKEN=()=>auth.currentUser.getIdToken();
 onAuthStateChanged(auth,user=>{window.QUIBO_AUTH_USER=user||null;document.body.classList.toggle("auth-locked",!user);document.getElementById("userBar").style.display=user?"flex":"none";if(user)document.getElementById("userLabel").textContent=user.displayName||user.email||"Account";window.dispatchEvent(new Event("quibo-auth-ready"));});
}
function friendly(e){const m={"auth/invalid-email":"Email address valid nahi hai.","auth/user-not-found":"Is email ka account nahi mila.","auth/wrong-password":"Password galat hai.","auth/invalid-credential":"Email ya password galat hai.","auth/email-already-in-use":"Is email se account pehle se bana hua hai.","auth/weak-password":"Password kam se kam 6 characters ka hona chahiye.","auth/popup-closed-by-user":"Google sign-in band kar diya gaya.","auth/unauthorized-domain":"Firebase Console mein website domain ko Authorized Domains mein add karo.","auth/network-request-failed":"Internet connection check karke dobara try karo."};return m[e.code]||"Sign-in nahi ho saka. Firebase settings check karo.";}
