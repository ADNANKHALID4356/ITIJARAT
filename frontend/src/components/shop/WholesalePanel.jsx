import React from 'react';
import { MapPin, MessageCircle, Package, Phone } from 'lucide-react';
import { formatPKR } from '../../utils/pricing';

/** Bulk pricing and supplier contact, for products sold wholesale. */
const WholesalePanel = ({ product }) => (
  <div className="space-y-6">
    {/* Wholesale Badge */}
    <div className="inline-flex items-center px-3 py-1 bg-green-100 text-green-800 text-sm font-medium rounded-full">
      <Package className="w-4 h-4 mr-1" />
      Wholesale Available
    </div>

    {/* Supplier Information */}
    <div className="bg-green-50 border border-green-200 rounded-lg p-6 mb-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">Supplier Information</h3>
      
      {product.wholesaleContact?.supplierName && (
        <div className="mb-3">
          <p className="text-sm text-gray-600">Supplier</p>
          <p className="text-base font-medium text-gray-900">{product.wholesaleContact.supplierName}</p>
        </div>
      )}

      {product.wholesaleContact?.minimumOrderQuantity && (
        <div className="mb-3">
          <p className="text-sm text-gray-600">Minimum Order</p>
          <p className="text-base font-medium text-gray-900">{product.wholesaleContact.minimumOrderQuantity}</p>
        </div>
      )}

      {product.wholesaleContact?.deliveryAreas && product.wholesaleContact.deliveryAreas.length > 0 && (
        <div className="mb-3">
          <p className="text-sm text-gray-600 mb-1">Delivery Areas</p>
          <div className="flex flex-wrap gap-2">
            {product.wholesaleContact.deliveryAreas.map((area, index) => (
              <span key={index} className="inline-flex items-center px-2 py-1 bg-white text-gray-700 text-xs rounded border border-gray-300">
                <MapPin className="w-3 h-3 mr-1" />
                {area}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>

    {/* Wholesale Pricing Table */}
    {product.wholesalePricing && product.wholesalePricing.length > 0 ? (
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Bulk Pricing</h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gray-100">
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-700 border">Quantity Range</th>
                <th className="px-4 py-3 text-right text-sm font-medium text-gray-700 border">Price Per Unit</th>
              </tr>
            </thead>
            <tbody>
              {product.wholesalePricing.map((range, index) => (
                <tr key={index} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-900 border">
                    {range.minQuantity} - {range.maxQuantity} units
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-green-600 border text-right">
                    {formatPKR(range.pricePerUnit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          * Prices are per unit. Total cost = Quantity × Price per unit
        </p>
      </div>
    ) : (
      <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <p className="text-sm text-blue-800">
          <strong>Contact for Pricing</strong> - Get custom quotes based on your order quantity
        </p>
      </div>
    )}

    {/* Contact Buttons */}
    <div className="flex gap-3">
      {product.wholesaleContact?.whatsappNumber && (
        <button
          onClick={() => {
            const message = `Hi! I'm interested in wholesale purchase of "${product.title}". Please share details about bulk pricing and availability.`;
            window.open(`https://wa.me/${product.wholesaleContact.whatsappNumber}?text=${encodeURIComponent(message)}`, '_blank');
          }}
          className="flex-1 bg-green-500 hover:bg-green-600 text-white px-4 py-2.5 rounded-lg transition-colors shadow-md hover:shadow-lg flex items-center justify-center gap-2"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="font-medium">WhatsApp</span>
        </button>
      )}
      
      {product.wholesaleContact?.contactNumber && (
        <button
          onClick={() => window.open(`tel:${product.wholesaleContact.contactNumber}`, '_self')}
          className="flex-1 bg-[#5B1830] hover:bg-[#350A1B] text-white px-4 py-2.5 rounded-lg transition-colors shadow-md hover:shadow-lg flex items-center justify-center gap-2"
        >
          <Phone className="w-5 h-5" />
          <span className="font-medium">Call</span>
        </button>
      )}
    </div>
  </div>
);

export default WholesalePanel;
