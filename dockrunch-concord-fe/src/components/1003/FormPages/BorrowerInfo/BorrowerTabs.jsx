import { useState, useMemo } from 'react';
import { useForm } from '@/context/1003FormContext';
import BorrowerInfo from './BorrowerInfo';

const BorrowerTabs = () => {
  const { identities } = useForm();
  const [activeTab, setActiveTab] = useState('borrower');

  const borrowers = useMemo(() => {
    return identities
      .filter(i => i.role === 'borrower' || i.role?.startsWith('co_borrower'))
      .map(i => ({
        id: i.role,
        label: i.role === 'borrower'
          ? 'Primary Borrower'
          : `Co-Borrower ${i.role.replace('co_borrower', '')}`
      }));
  }, [identities]);

  return (
    <>
      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        {borrowers.map(b => (
          <button
            key={b.id}
            className={`tabButton ${activeTab === b.id ? 'active' : ''}`}
            onClick={() => setActiveTab(b.id)}
          >
            {b.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <BorrowerInfo borrowerRole={activeTab} />
    </>
  );
};

export default BorrowerTabs;
