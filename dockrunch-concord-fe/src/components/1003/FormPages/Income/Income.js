import { useState, useEffect, useMemo, useCallback } from 'react';
import { useForm } from '@/context/1003FormContext';
import styles from '@/styles/1003.module.css';
import incomeStyles from '@/styles/Income.module.css';
import NextBackButtons from '../../NextBackButtons';
import EmploymentDetail from './EmploymentDetail';
import AddEmploymentDetail from './AddEmploymentDetail';
import EmploymentDetailSelection from './EmploymentDetailSelection';
import SaveButton from '../../SaveButton';
import { formatDateOnlyForStorage } from '@/utils/dates';
import { buildIncomeBorrowerTabs, formatIncomeRoleDisplay } from '@/utils/incomeBorrowerTabs';
import { buildFormIncomeFromBorrowers, getBorrowerPage } from '@/utils/borrowerProfiles';

const normalizeEmploymentDetailDates = (employmentDetail = {}) => {
	const normalizedPaystubStartDate =
		formatDateOnlyForStorage(employmentDetail.paystub_start_date) || '';
	const normalizedStartDate =
		formatDateOnlyForStorage(
			employmentDetail.start_date || employmentDetail.paystub_start_date
		) || null;
	const normalizedEndDate =
		formatDateOnlyForStorage(employmentDetail.end_date) || null;

	return {
		...employmentDetail,
		paystub_start_date: normalizedPaystubStartDate,
		start_date: normalizedStartDate,
		end_date: normalizedEndDate,
	};
};

const normalizeIncomeRecordDates = (incomeRecord = {}) => ({
	...incomeRecord,
	employment_details: Array.isArray(incomeRecord.employment_details)
		? incomeRecord.employment_details.map(normalizeEmploymentDetailDates)
		: incomeRecord.employment_details,
});

const getIncomeRecordUiId = (record = {}, index = 0) => (
	String(record?.id ?? record?.file_id ?? record?.file ?? `${record?.identity_role || 'income'}-${index}`)
);

const Income = () => {
	const { borrowersInfo, updateBorrowerPage, markPageCompleted, moveToNextPage } = useForm();
	const [activeTab, setActiveTab] = useState('primary_borrower');
	const [selectedIncomeId, setSelectedIncomeId] = useState('');
	const [addingNew, setAddingNew] = useState(false);

	const allIncomeData = useMemo(
		() => buildFormIncomeFromBorrowers(borrowersInfo),
		[borrowersInfo]
	);
	const allIncomeRecords = useMemo(
		() => (allIncomeData.incomes || []).map(normalizeIncomeRecordDates),
		[allIncomeData]
	);
	const tabs = useMemo(
		() => buildIncomeBorrowerTabs(borrowersInfo, allIncomeRecords),
		[borrowersInfo, allIncomeRecords]
	);
	const activeBorrower = useMemo(
		() => (borrowersInfo || []).find((borrower) => borrower?.role === activeTab) || null,
		[activeTab, borrowersInfo]
	);
	const activeBorrowerIncomeRecords = useMemo(() => {
		const incomePage = getBorrowerPage(activeBorrower, 'income');
		const records = Array.isArray(incomePage?.incomes) ? incomePage.incomes : [];
		return records.map(normalizeIncomeRecordDates).map((record, index) => ({
			...record,
			_uiId: getIncomeRecordUiId(record, index),
		}));
	}, [activeBorrower]);

	useEffect(() => {
		if (!tabs.length) return;
		if (!tabs.some((tab) => tab.role === activeTab)) {
			setActiveTab(tabs[0].role);
			setSelectedIncomeId('');
		}
	}, [activeTab, tabs]);

	useEffect(() => {
		if (activeBorrowerIncomeRecords.length > 0 && !selectedIncomeId) {
			setSelectedIncomeId(activeBorrowerIncomeRecords[0]._uiId);
		} else if (
			selectedIncomeId &&
			!activeBorrowerIncomeRecords.some((record) => record._uiId === selectedIncomeId)
		) {
			setSelectedIncomeId(activeBorrowerIncomeRecords[0]?._uiId || '');
		} else if (activeBorrowerIncomeRecords.length === 0) {
			setSelectedIncomeId('');
		}
	}, [activeBorrowerIncomeRecords, selectedIncomeId]);

	const optionsToShow = useMemo(() => {
		return activeBorrowerIncomeRecords
			.filter((record) => Array.isArray(record?.employment_details) && record.employment_details.length > 0)
			.map((record) => {
				const employerName = record.employment_details[0]?.employer_name || 'No employer';
				return {
					id: record._uiId,
					label: `${record.identity_name} - ${employerName}`,
					validation_errors: record.validation_errors?.length || 0,
					paystub_start_date: record.employment_details[0]?.paystub_start_date || null,
					role: record.identity_role,
				};
			});
	}, [activeBorrowerIncomeRecords]);

	const selectedIncomeDetails = useMemo(
		() => activeBorrowerIncomeRecords.find((record) => record._uiId === selectedIncomeId) || {},
		[activeBorrowerIncomeRecords, selectedIncomeId]
	);

	const selectedBorrowerForNewIncome = useMemo(() => {
		const activeBorrowerTab = tabs.find((tab) => tab.role === activeTab);
		if (!activeBorrowerTab) return null;
		return {
			id: activeBorrower?.id ?? activeBorrowerTab.id,
			name: activeBorrower?.name || activeBorrowerTab.name,
			role: activeBorrower?.role || activeBorrowerTab.role,
			roleDisplay: activeBorrowerTab.role_display || formatIncomeRoleDisplay(activeTab),
		};
	}, [activeBorrower, activeTab, tabs]);

	const persistIncomeRecords = useCallback((nextRecords) => {
		if (!activeBorrower?.id) return;
		updateBorrowerPage(activeBorrower.id, 'income', {
			incomes: nextRecords.map(({ _uiId, ...record }) => record),
		});
	}, [activeBorrower, updateBorrowerPage]);

	const handleTabChange = useCallback((tabRole) => {
		setActiveTab(tabRole);
		setSelectedIncomeId('');
		setAddingNew(false);
	}, []);

	const handleIncomeSelection = useCallback((incomeId) => {
		setSelectedIncomeId(String(incomeId || ''));
	}, []);

	const handleAddNew = useCallback(() => {
		setAddingNew(true);
	}, []);

	const handleIncomeDetailUpdate = useCallback((updatedData) => {
		if (!selectedIncomeId) return;
		const updatedRecords = activeBorrowerIncomeRecords.map((income) => (
			income._uiId === selectedIncomeId
				? normalizeIncomeRecordDates({ ...income, ...updatedData })
				: income
		));
		persistIncomeRecords(updatedRecords);
	}, [activeBorrowerIncomeRecords, persistIncomeRecords, selectedIncomeId]);

	const handleAddNewEmployment = useCallback((newEmploymentRecord) => {
		const recordId = newEmploymentRecord.id || `manual-${Date.now()}`;
		const record = normalizeIncomeRecordDates({
			...newEmploymentRecord,
			id: recordId,
			_uiId: String(recordId),
		});
		const updatedRecords = [...activeBorrowerIncomeRecords, record];
		persistIncomeRecords(updatedRecords);
		setAddingNew(false);
		setSelectedIncomeId(record._uiId);
	}, [activeBorrowerIncomeRecords, persistIncomeRecords]);

	const handleEmploymentDelete = useCallback(() => {
		if (!selectedIncomeId) return;
		const updatedRecords = activeBorrowerIncomeRecords.filter(
			(record) => record._uiId !== selectedIncomeId
		);
		persistIncomeRecords(updatedRecords);
		setSelectedIncomeId(updatedRecords[0]?._uiId || '');
	}, [activeBorrowerIncomeRecords, persistIncomeRecords, selectedIncomeId]);

	const onSave = useCallback(() => {}, []);

	const markAsCompleted = useCallback(() => {
		markPageCompleted('income');
		moveToNextPage();
	}, [markPageCompleted, moveToNextPage]);

	return (
		<div className={styles.formPage}>
			<div className={[styles.formTitle, 'relative '].join(' ')}>
				<h2>Income & Employment</h2>
				<div className='flex flex-row gap-2 '>
					<div className=' flex flex-row-reverse gap-2 mb-1'>
						<SaveButton />
					</div>
					<button
						className='actionButton h-fit'
						onClick={markAsCompleted}
					>
						Mark as Complete
					</button>
				</div>
			</div>
			<div className={styles.formTitle}>
				<h3>Employment Details</h3>
			</div>
			<div className={incomeStyles.tabWrapper}>
				<div className={incomeStyles.tabList}>
					{tabs.map((person) => (
						<button
							key={person.role}
							onClick={() => handleTabChange(person.role)}
							className={`${incomeStyles.tabButton} ${activeTab === person.role ? incomeStyles.activeTab : ''}`}
						>
							<div className="truncate">
								<div className="font-medium text-sm leading-tight">
									{person.name}
								</div>
								<div className="text-xs text-gray-500 mt-1">
									{person.role_display}
								</div>
							</div>
						</button>
					))}
				</div>
				<div className={incomeStyles.tabContent}>
					{!addingNew && (
						<EmploymentDetailSelection
							optionsToShow={optionsToShow}
							selectedIncomeDetails={selectedIncomeDetails}
							handleIncomeSelection={handleIncomeSelection}
							handleAddNew={handleAddNew}
						/>
					)}
					{!addingNew && Object.keys(selectedIncomeDetails).length > 0 && (
						<EmploymentDetail
							id={selectedIncomeId}
							name={`${selectedIncomeDetails.identity_name} (${selectedIncomeDetails.identity_role_display || formatIncomeRoleDisplay(selectedIncomeDetails.identity_role)})`}
							employmentDetails={selectedIncomeDetails.employment_details?.[0]}
							fileID={selectedIncomeDetails?.file_id}
							handleEmploymentUpdate={handleIncomeDetailUpdate}
							onDelete={handleEmploymentDelete}
						/>
					)}
					{addingNew && (
						<AddEmploymentDetail
							identity={selectedBorrowerForNewIncome}
							incomeDetails={allIncomeRecords.filter((data) => data?.identity === selectedBorrowerForNewIncome?.id)}
							onSave={handleAddNewEmployment}
							onCancel={() => setAddingNew(false)}
						/>
					)}
				</div>
			</div>
			<NextBackButtons onSave={onSave} />
		</div>
	);
};

export default Income;
