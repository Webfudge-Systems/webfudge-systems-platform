// Upload allowlist: only the file kinds the apps actually take (images, video, audio, documents,
// spreadsheets, archives). Scripts, executables and SVG (can carry script) are refused by detected
// type, so a "selfie.jpg.php" is rejected even though its name ends in .jpg.
const uploadSecurity = {
  allowedTypes: [
    'image/*', 'video/*', 'audio/*',
    'application/pdf', 'text/plain', 'text/csv', 'text/markdown',
    'application/json', 'application/zip',
    'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.*',
    'application/octet-stream',
  ],
  deniedTypes: [
    'image/svg+xml', 'text/html', 'application/xhtml+xml', 'text/javascript', 'application/javascript',
    'application/x-httpd-php', 'application/x-php', 'text/x-php', 'application/x-sh', 'application/x-msdownload',
    'application/x-executable', 'application/x-dosexec',
  ],
};
const uploadSizeLimit = 200 * 1024 * 1024; // ads video uploads go up to 200 MB

module.exports = ({ env }) => ({
  // Keep users-permissions enabled for user model, but use custom auth
  'users-permissions': {
    config: {
      register: {
        allowedFields: ['firstName', 'lastName']
      }
    }
  },
  // Files go to S3 when a bucket is configured. Without one (local development, tests) Strapi's own
  // local provider keeps them in public/uploads, so uploading works on a fresh checkout too.
  upload: env('AWS_S3_BUCKET')
    ? {
        config: {
          sizeLimit: uploadSizeLimit,
          security: uploadSecurity,
          provider: 'aws-s3',
          providerOptions: {
            baseUrl: env('CDN_URL'),
            rootPath: env('CDN_ROOT_PATH', ''),
            s3Options: {
              credentials: {
                accessKeyId: env('AWS_ACCESS_KEY_ID'),
                secretAccessKey: env('AWS_SECRET_ACCESS_KEY'),
              },
              region: env('AWS_REGION'),
              params: {
                Bucket: env('AWS_S3_BUCKET'),
              },
            },
          },
          actionOptions: {
            upload: {},
            uploadStream: {},
            delete: {},
          },
        },
      }
    : { config: { sizeLimit: uploadSizeLimit, security: uploadSecurity } },
});
