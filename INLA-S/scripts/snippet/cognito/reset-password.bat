aws cognito-idp admin-set-user-password `
  --user-pool-id ap-southeast-1_2d8iwcBko `
  --username test.sales@inla.vn `
  --password $env:SIT_USER_PWD `
  --profile inla-admin `
  --region ap-southeast-1