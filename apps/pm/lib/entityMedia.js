/**
 * Shared media props for EntityActivityPanel and EntityFilesPanel (PM).
 */
import { uploadFilesToStrapi, getApiUrl } from '@webfudge/utils';
import strapiClient from './strapiClient';
import entityAttachmentService from './api/entityAttachmentService';

export const PM_API_BASE =
  getApiUrl();

export async function uploadChatFiles(files) {
  return uploadFilesToStrapi(files, { post: (path, body) => strapiClient.post(path, body) });
}

export const entityChatMediaProps = {
  apiBase: PM_API_BASE,
  uploadFilesFn: uploadChatFiles,
};

export const entityFilesPanelProps = {
  apiBase: PM_API_BASE,
  listFn: entityAttachmentService.list,
  uploadFn: entityAttachmentService.upload,
  deleteFn: entityAttachmentService.delete,
};
