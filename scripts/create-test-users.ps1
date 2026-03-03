Write-Host "`n=== TEST KULLANICILARI OLUŞTURULUYOR ===" -ForegroundColor Cyan

# Admin kullanıcısı
Write-Host "`n1. Admin kullanıcısı oluşturuluyor..." -ForegroundColor Yellow
$adminBody = @{
    username = "admin"
    email = "admin@test.com"
    password = "admin123"
    role = "admin"
} | ConvertTo-Json

try {
    $adminResponse = Invoke-RestMethod -Uri "http://localhost:3000/api/auth/register" -Method POST -Body $adminBody -ContentType "application/json"
    Write-Host "✅ Admin oluşturuldu: $($adminResponse.user.username)" -ForegroundColor Green
} catch {
    Write-Host "⚠️ Admin oluşturulamadı (zaten var olabilir)" -ForegroundColor Red
}

# Normal kullanıcı
Write-Host "`n2. Normal kullanıcı oluşturuluyor..." -ForegroundColor Yellow
$userBody = @{
    username = "user"
    email = "user@test.com"
    password = "user123"
    role = "user"
} | ConvertTo-Json

try {
    $userResponse = Invoke-RestMethod -Uri "http://localhost:3000/api/auth/register" -Method POST -Body $userBody -ContentType "application/json"
    Write-Host "✅ User oluşturuldu: $($userResponse.user.username)" -ForegroundColor Green
} catch {
    Write-Host "⚠️ User oluşturulamadı (zaten var olabilir)" -ForegroundColor Red
}

Write-Host "`n=== TEST BİLGİLERİ ===" -ForegroundColor Cyan
Write-Host "Admin Giriş: admin / admin123" -ForegroundColor White
Write-Host "User Giriş: user / user123" -ForegroundColor White
Write-Host "`nŞimdi http://localhost:5173 adresinde giriş yapabilirsiniz!`n" -ForegroundColor Green
