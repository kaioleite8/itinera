export function isDeviceLocked(): boolean;
export function lockDevice(): void;
export function unlockDevice(): void;
export function watchDeviceLock(listener: (locked:boolean)=>void): ()=>void;
