import React from 'react';
import { PreviewStatusBar } from './PreviewStatusBar';
export function PreparationHeader({onEnd,speaking=false,camera=false}:{onEnd():void;speaking?:boolean;camera?:boolean}){
  return <><PreviewStatusBar separateAssets width={421} figmaNode={speaking?'834:10761':camera?'230:5055':'284:2049'}/><header className="preparation-header"><button type="button" className="preparation-header__close" aria-label="End conversation" onClick={onEnd}><img src="/assets/signing-preparation/close.svg" width="24" height="24" alt=""/></button><img src="/assets/signing-home/header-logo.svg" width="95" height="35" alt="enme"/></header></>;
}
