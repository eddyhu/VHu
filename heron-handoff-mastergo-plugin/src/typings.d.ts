declare module '*.png';
declare module '*.svg';
declare module '*.jpg';
declare module '*.gif';
declare module '*.webp';

declare const process: {
  env: {
    [key: string]: string | undefined;
  };
};

declare function require(path: string): any;
