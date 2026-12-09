/**
 * Dev Cognito `custom:userId` theo sales username, cho dev quotation seed.
 * Mã báo giá (`quotations.quotation_code`, QUO-YYMMDD-XXX-NNN) chính là Số YCBG của BM02 (SAL-07); không có field
 * «số YCBG» riêng. Mã do hàm DB `next_quotation_code(sales_username, user_id)` sinh (`042`/`048`); XXX = 3 chữ số
 * cuối của user id dưới đây.
 */
const DEV_SALES_USER_ID = {
  "sales.ton@inla.vn": "100963",
  "sales.phuong@inla.vn": "100247",
  "sales.vu@inla.vn": "100108",
  "sales.hiep@inla.vn": "100517",
  "sales.dai@inla.vn": "100901",
  "sales.lam@inla.vn": "100334",
  // Tài khoản test của user (SIT/IT dùng chung); 123 = 3 chữ số cuối của sub Cognito, khớp mã báo giá app sinh.
  "test.sales@inla.vn": "100123",
};

function resolveDevSalesUserId(salesUsername) {
  return DEV_SALES_USER_ID[salesUsername] ?? null;
}

module.exports = {
  DEV_SALES_USER_ID,
  resolveDevSalesUserId,
};
