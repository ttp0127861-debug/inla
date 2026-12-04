const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");

/**
 * Nhờ Lambda s3 xóa mọi object dưới `quotations/{code}/` sau khi xóa nháp.
 * Module này không dùng S3 client: chỉ gọi Lambda s3 qua Lambda Invoke (bất đồng bộ, không qua API Gateway).
 * Gọi lỗi hoặc thiếu `S3_LAMBDA_NAME` thì chỉ ghi log; nháp đã xóa trong DB vẫn trả 204.
 */
async function requestQuotationObjectsCleanup(code, client = new LambdaClient({})) {
  const functionName = (process.env.S3_LAMBDA_NAME || "").trim();
  if (!functionName) {
    console.warn(JSON.stringify({ msg: "S3_LAMBDA_NAME not set; quotation objects not cleaned", quotationCode: code }));
    return false;
  }
  try {
    await client.send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: "Event",
        Payload: Buffer.from(
          JSON.stringify({ source: "inla.quotation", action: "deleteQuotationObjects", quotationCode: code })
        ),
      })
    );
    return true;
  } catch (error) {
    console.error(
      JSON.stringify({ msg: "quotation objects cleanup invoke failed", quotationCode: code, error: error.message })
    );
    return false;
  }
}

module.exports = { requestQuotationObjectsCleanup };
