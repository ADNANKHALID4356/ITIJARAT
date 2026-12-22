import React, { useState } from 'react';
import {
  HeroCardManagement,
  BannerManagement,
  CardManagement,
  CategorySettings,
  StaticCategoryManagement,
  FeaturedProductsManager,
  PremiumProductsManager,
  SpecialProductsManager
} from '../../../components/admin/homepage';

const HomepageManagement = () => {
  const [activeTab, setActiveTab] = useState('hero-cards');

  const tabs = [
    { id: 'hero-cards', label: 'Hero Cards' },
    { id: 'banner', label: 'Banner Management' },
    { id: 'cards', label: 'Card Management' },
    { id: 'categories', label: 'Category Pictures' },
    { id: 'static-categories', label: 'Static Category Cards' },
    { id: 'best-sellers', label: 'Best Sellers' },
    { id: 'premium', label: 'Premium Products' },
    { id: 'featured', label: 'Featured Products' },
  ];

  const renderTabContent = () => {
    switch (activeTab) {
      case 'hero-cards':
        return <HeroCardManagement />;
      case 'banner':
        return <BannerManagement />;
      case 'cards':
        return <CardManagement />;
      case 'categories':
        return <CategorySettings />;
      case 'best-sellers':
        return <SpecialProductsManager key="best-sellers" type="best-sellers" />;
      case 'premium':
        return <PremiumProductsManager />;
      case 'featured':
        return <FeaturedProductsManager />;
      case 'static-categories':
        return <StaticCategoryManagement />;
      default:
        return null;
    }
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-800 mb-6">Homepage Management</h1>
      
      {/* Tab Navigation */}
      <div className="border-b border-gray-200 mb-6">
        <nav className="-mb-px flex flex-wrap gap-x-7">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`
                whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm
                ${activeTab === tab.id
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}
              `}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="bg-white rounded-lg shadow p-6">
        {renderTabContent()}
      </div>
    </div>
  );
};

export default HomepageManagement;
