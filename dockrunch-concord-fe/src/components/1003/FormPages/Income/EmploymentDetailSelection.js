import { useForm } from '@/context/1003FormContext';
import useFileDownloader from '@/hooks/useFileDownloader';
import NoRecentPaystubs from './NoRecentPaystubs';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import Select, { components } from 'react-select';
import incomeStyles from '@/styles/Income.module.css';
import {
    formatDateOnlyForDisplay,
    parseBusinessDate,
} from '@/utils/dates';

const EmploymentDetailSelection = ({ optionsToShow, selectedIncomeDetails, handleIncomeSelection, handleAddNew }) => {

    const { handleDownload } = useFileDownloader();
    const { files } = useForm();

    const formatMMDDYYYY = (dateString) => {
        return formatDateOnlyForDisplay(dateString, {
            month: '2-digit',
            day: '2-digit',
            year: 'numeric',
        }).replaceAll('/', '') || '—';
    };

    const handleFileDownload = () => {
		const file = files.find(file => file.id === selectedIncomeDetails.file_id);
		if (file) {
			handleDownload(file.file, file.name);
		}
	};

    // Custom Option component
    const CustomOption = (props) => (
        <components.Option {...props}>
            {props.data.label}
            {props.data.validation_errors === 1 && <span style={{ color: 'red' }}> **</span>}
        </components.Option>
    );

    // Custom SingleValue component (for selected value display)
    const CustomSingleValue = (props) => (
        <components.SingleValue {...props}>
            {props.data.label}
            {props.data.validation_errors === 1 && <span style={{ color: 'red' }}> **</span>}
        </components.SingleValue>
    );

    // Transform options
    const selectOptions = optionsToShow
        .sort((a, b) => (parseBusinessDate(b.paystub_start_date)?.getTime() || 0) - (parseBusinessDate(a.paystub_start_date)?.getTime() || 0))
        .map((item, index) => ({
            ...item,
            validation_errors: index === 0 ? item.validation_errors : 1
        }))
        .map(option => ({
            value: option.id,
            label: option.label,
            validation_errors: option.validation_errors,
            ...option
        }));

    return (
        <div className='flex flex-row justify-between mb-4 bg-inherit'>
            {optionsToShow.length > 0 && (
                <div>
                    <label htmlFor="employmentSelect" className={incomeStyles.dropdownLabel}>
                        Select Employment Detail
                    </label>
                    <Select
                        id="employmentSelect"
                        value={selectOptions.find(option => option.value === (selectedIncomeDetails?._uiId || selectedIncomeDetails?.id))}
                        onChange={(selectedOption) => handleIncomeSelection(selectedOption?.value)}
                        options={selectOptions}
                        components={{ Option: CustomOption, SingleValue: CustomSingleValue }}
                    />
                </div>
            )}
            {Object.keys(selectedIncomeDetails).length > 0 && (
                <div className='flex flex-col items-start justify-end gap-2'>
                    <NoRecentPaystubs incomeDetails={optionsToShow} />
                    <button
                        onClick={handleFileDownload}
                        className="text-blue-600 hover:text-blue-800 underline hover:no-underline cursor-pointer bg-transparent border-none p-0 font-inherit"
                        title="Click to download file"
                    >
                        {files.find(file => file.id === selectedIncomeDetails.file_id)?.name}
                    </button>
                    <div className="text-sm text-gray-600">
                        Paystub Start Date: {formatMMDDYYYY(
                            selectedIncomeDetails?.employment_details?.[0]?.paystub_start_date
                            || selectedIncomeDetails?.employment_details?.[0]?.start_date
                        )}
                    </div>
                </div>
            )}
            <button
                onClick={handleAddNew}
                className="actionButton h-12"
            >
                <FontAwesomeIcon
                    style={{ width: '16px', height: '16px' }}
                    icon={faPlus}
                    title="Add New Employment"
                />
            </button>
        </div>
    )
}

export default EmploymentDetailSelection
