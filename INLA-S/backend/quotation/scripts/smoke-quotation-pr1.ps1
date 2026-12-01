# PR1 smoke checklist — run against API base URL with valid JWTs per role.
# Requires: $env:API_BASE, $env:SALES_TOKEN, $env:QA_TOKEN, $env:DIRECTOR_TOKEN, customer/contact UUIDs.

param(
  [string]$ApiBase = $env:API_BASE,
  [string]$CustomerId = $env:SMOKE_CUSTOMER_ID,
  [string]$ContactId = $env:SMOKE_CONTACT_ID,
  [switch]$RunCreate
)

if (-not $ApiBase) { Write-Error "Set API_BASE or -ApiBase"; exit 1 }
if (-not $env:SALES_TOKEN) { Write-Error "Set SALES_TOKEN (Bearer)"; exit 1 }

$headers = @{ Authorization = "Bearer $($env:SALES_TOKEN)"; "Content-Type" = "application/json" }

$bm02Line = @{
  lineNumber            = 1
  itemName              = "BM02 smoke SKU"
  fgCode                = "FG-TEST"
  fluteType             = "BC"
  layerCount            = 3
  innerLengthMm         = 400
  innerWidthMm          = 300
  innerHeightMm         = 200
  quantity              = 1000
  boxCategory           = "Thùng nắp đối khẩu"
  boxStyle              = "Dán"
  paperStructureNote    = "3 lớp"
  productWeightG        = 12000
  burstWithDriverNote   = "14"
  compressionStrengthNote = "8"
  printColorCount       = 0
  moistureResistance    = "Không chống thấm"
  laminationKind        = "Không cán màng"
  outerCoating          = "Không phủ ngoài"
  deliveryLocation      = "HCMC"
}

Write-Host "1. POST /quotations (draft + BM02 lineItems including 023 fields)..."
$createBody = @{
  customerId    = $CustomerId
  contactId     = $ContactId
  salesNote     = "smoke"
  printingDescription = "Logo 1 màu"
  lineItems     = @($bm02Line)
} | ConvertTo-Json -Depth 8

if ($RunCreate) {
  if (-not $CustomerId) { Write-Error "Set SMOKE_CUSTOMER_ID for -RunCreate"; exit 1 }
  $created = Invoke-RestMethod -Method POST -Uri "$ApiBase/quotations" -Headers $headers -Body $createBody
  $code = $created.quotation.code
  Write-Host "   -> 201 code=$code"
  $detail = Invoke-RestMethod -Method GET -Uri "$ApiBase/quotations/$code" -Headers $headers
  $line = $detail.lineItems[0]
  $product = $line.salesData.productSpec
  $technical = $line.salesData.technicalSpec
  $mfg = $line.salesData.manufacturalSpec
  if (-not $product.itemName) { Write-Error "GET round-trip missing salesData.productSpec.itemName"; exit 1 }
  foreach ($prop in @("boxCategory", "boxStyle")) {
    if (-not $product.$prop) { Write-Error "GET round-trip missing salesData.productSpec.$prop"; exit 1 }
  }
  foreach ($prop in @("moistureResistance", "laminationKind", "outerCoating")) {
    if (-not $mfg.$prop) { Write-Error "GET round-trip missing salesData.manufacturalSpec.$prop"; exit 1 }
  }
  if (-not $technical.paperStructureNote) { Write-Error "GET round-trip missing salesData.technicalSpec.paperStructureNote"; exit 1 }
  if ($line.fluteType) { Write-Error "GET must not expose flat lineItems[0].fluteType"; exit 1 }
  Write-Host "   -> GET lineItems[0].salesData nested BM02+023 OK"
} else {
  Write-Host "   -> Pass -RunCreate with SMOKE_CUSTOMER_ID to invoke API (body template above)."
}

Write-Host "2. PUT draft: add second line with printColorCount=3 + inkCoverageBand=le_30"
Write-Host "3. POST /quotations/{code}/submit — expect 200 when lines match Sales submit rules"
Write-Host "4. Resubmit/clone regression: box_category + lamination_kind preserved on new cycle"
Write-Host "5. POST .../tasks/qa_review/complete as QA without QA payload -> expect 400"
Write-Host "6. PUT .../qa with qualityAssessmentResult; complete -> 200"
Write-Host "7. PATCH .../business-outcome when approved (SALES owner)"

Write-Host "`nDone — configure tokens and -RunCreate for automated BM02 round-trip."
