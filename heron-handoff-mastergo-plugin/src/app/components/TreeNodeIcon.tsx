import React from 'react';
import {Sider, FileText, Folder} from './icons';

const TreeNodeIcon = function({data}) {
  const isFolder = String(data.key).startsWith('temp-');
  const isPage = data.isPage || (!isFolder && Array.isArray(data.children));
  return isPage ? <Sider /> : isFolder ? <Folder /> : <FileText />;
};

export default TreeNodeIcon;
