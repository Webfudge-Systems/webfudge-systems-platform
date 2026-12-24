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
    : { config: { sizeLimit: 200 * 1024 * 1024 } },
});
