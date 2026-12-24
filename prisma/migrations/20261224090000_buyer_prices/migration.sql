-- AlterTable
ALTER TABLE "Buyer" ADD COLUMN     "ownPoNumber" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "BuyerPrice" (
    "buyerId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "price" DECIMAL(14,2) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuyerPrice_pkey" PRIMARY KEY ("buyerId","productId")
);

-- CreateIndex
CREATE INDEX "BuyerPrice_productId_idx" ON "BuyerPrice"("productId");

-- AddForeignKey
ALTER TABLE "BuyerPrice" ADD CONSTRAINT "BuyerPrice_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerPrice" ADD CONSTRAINT "BuyerPrice_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerPrice" ADD CONSTRAINT "BuyerPrice_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

