let observedGrant=false;

/** Remember an actual granted local stream, never a consent-dialog click. No persistent storage. */
export function recordCameraPermission(){observedGrant=true;}

/** The browser is authoritative; remembered consent never overrides prompt/denied. */
export async function canResumeCamera(permissions:Pick<Permissions,'query'>|undefined=typeof navigator==='undefined'?undefined:navigator.permissions):Promise<boolean>{
 if(permissions){try{return (await permissions.query({name:'camera' as PermissionName})).state==='granted';}catch{/* Some browsers do not support querying camera permission. */}}
 return observedGrant;
}
