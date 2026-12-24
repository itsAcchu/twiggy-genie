-- Support order-scoped item reads and due-status simulator scans.
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
