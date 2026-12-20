-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Category_businessId_idx" ON "Category"("businessId");

-- CreateIndex
CREATE INDEX "HolidayRequest_userId_date_idx" ON "HolidayRequest"("userId", "date");

-- CreateIndex
CREATE INDEX "HolidayRequest_shiftId_idx" ON "HolidayRequest"("shiftId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PushToken_userId_idx" ON "PushToken"("userId");

-- CreateIndex
CREATE INDEX "Rota_businessId_idx" ON "Rota"("businessId");

-- CreateIndex
CREATE INDEX "Rota_locationId_idx" ON "Rota"("locationId");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Shift_rotaId_idx" ON "Shift"("rotaId");

-- CreateIndex
CREATE INDEX "Shift_userId_date_idx" ON "Shift"("userId", "date");

-- CreateIndex
CREATE INDEX "ShiftTemplate_businessId_idx" ON "ShiftTemplate"("businessId");

-- CreateIndex
CREATE INDEX "ShiftTemplate_locationId_idx" ON "ShiftTemplate"("locationId");

-- CreateIndex
CREATE INDEX "StoreAccess_locationId_idx" ON "StoreAccess"("locationId");

-- CreateIndex
CREATE INDEX "SwapRequest_shiftId_idx" ON "SwapRequest"("shiftId");

-- CreateIndex
CREATE INDEX "SwapRequest_requesterId_idx" ON "SwapRequest"("requesterId");

-- CreateIndex
CREATE INDEX "SwapRequest_acceptorId_idx" ON "SwapRequest"("acceptorId");

-- CreateIndex
CREATE INDEX "User_businessId_idx" ON "User"("businessId");

-- CreateIndex
CREATE INDEX "User_locationId_idx" ON "User"("locationId");

-- CreateIndex
CREATE INDEX "User_categoryId_idx" ON "User"("categoryId");

-- CreateIndex
CREATE INDEX "UserWorkStore_locationId_idx" ON "UserWorkStore"("locationId");

