/* Local CPU positioning only. No camera acquisition, network upload or landmark persistence. */
let tasks=[],ready=false,busy=false;
const inside=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0.01&&p.x<=0.99&&p.y>=0.01&&p.y<=0.99;
const observed=p=>inside(p)&&(p.visibility??1)>=0.6&&(p.presence??1)>=0.6;
const box=(points,id,kind)=>{
  const valid=points.filter(inside),xs=valid.map(p=>p.x),ys=valid.map(p=>p.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys),padX=(right-left)*0.12,padY=(bottom-top)*0.12;
  const x=Math.max(0,left-padX),y=Math.max(0,top-padY);
  return {id,kind,x,y,width:Math.min(1,right+padX)-x,height:Math.min(1,bottom+padY)-y};
};
self.onmessage=async({data})=>{
  if(data.type==='init'){
    if(ready||busy)return;busy=true;const start=performance.now();
    try{
      const {FilesetResolver,FaceLandmarker,HandLandmarker,PoseLandmarker}=await import('./vision_bundle.mjs');
      const base=new URL('./',self.location.href).href;
      const files=await FilesetResolver.forVisionTasks(base+'wasm');
      const options=name=>({baseOptions:{modelAssetPath:base+'models/'+name,delegate:'CPU'},runningMode:'VIDEO',canvas:new OffscreenCanvas(640,480)});
      tasks.push(await FaceLandmarker.createFromOptions(files,{...options('face_landmarker.task'),numFaces:1,minFaceDetectionConfidence:0.5,minFacePresenceConfidence:0.5,minTrackingConfidence:0.5,outputFaceBlendshapes:false,outputFacialTransformationMatrixes:false}));
      tasks.push(await HandLandmarker.createFromOptions(files,{...options('hand_landmarker.task'),numHands:2,minHandDetectionConfidence:0.5,minHandPresenceConfidence:0.5,minTrackingConfidence:0.5}));
      tasks.push(await PoseLandmarker.createFromOptions(files,{...options('pose_landmarker_full.task'),numPoses:1,minPoseDetectionConfidence:0.5,minPosePresenceConfidence:0.5,minTrackingConfidence:0.5,outputSegmentationMasks:false}));
      ready=true;self.postMessage({type:'ready',initMs:performance.now()-start,version:'0.10.32',delegate:'CPU'});
    }catch{for(const task of tasks)task.close();tasks=[];self.postMessage({type:'error',reason:'DETECTOR_INITIALIZATION_FAILED'});}
    finally{busy=false;}
    return;
  }
  if(data.type!=='frame')return;
  const {bitmap,id,timestamp}=data;
  if(!ready||busy){bitmap?.close();return;}
  busy=true;const start=performance.now();
  try{
    const face=tasks[0].detectForVideo(bitmap,timestamp).faceLandmarks[0];
    const handResult=tasks[1].detectForVideo(bitmap,timestamp),hands=handResult.landmarks;
    const pose=tasks[2].detectForVideo(bitmap,timestamp).landmarks[0];
    const faceVisible=!!face&&face.length>=100&&face.filter(inside).length/face.length>=0.8;
    const visibleHands=hands.map((points,index)=>({points,index})).filter(({points})=>points.length===21&&[0,5,9,13,17].every(i=>inside(points[i]))&&points.filter(inside).length>=15);
    const handCount=visibleHands.length;
    // Upper torso: observed shoulders plus at least one elbow. Hips need not fit a seated preview.
    const upperBodyVisible=!!pose&&[11,12].every(i=>observed(pose[i]))&&[13,14].some(i=>observed(pose[i]))&&Math.abs(pose[11].x-pose[12].x)>=0.08;
    // Raw landmarks stay here. Coarse rectangles are ephemeral local drawing instructions only.
    const boxes=faceVisible?[box(face,'face','face')]:[];
    for(const {points,index} of visibleHands)boxes.push(box(points,'hand-'+(handResult.handedness[index]?.[0]?.categoryName??index),'hand'));
    self.postMessage({type:'result',id,face:faceVisible,handCount,upperBody:upperBodyVisible,boxes,processingMs:performance.now()-start});
  }catch{self.postMessage({type:'error',reason:'DETECTOR_PROCESSING_FAILED'});}
  finally{bitmap.close();busy=false;}
};
