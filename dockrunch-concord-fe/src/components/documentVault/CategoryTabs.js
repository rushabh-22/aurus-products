import styles from '@/styles/document-vault.module.css';
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import useFaIcon from "@/hooks/useFaIcon";
import { useAuth } from '@/context/AuthContext';
// import { CategoryList } from '@/utils/lib';

const CategoryTabs = ({ selectedCategory, handleClick, filter = [] }) => {

    const FaIcon = useFaIcon();
    const { CategoryList } = useAuth();
    const CategoriesWithAll = [{ name: 'All', icon: 'folder' }, ...CategoryList];

    return (
        <div className={styles.categoryFiltersInline}>
            {CategoriesWithAll.filter(cat => filter.includes(cat.name)).map((category, idx) => (
               <button
    key={idx}
    onClick={() => handleClick(category.name)}
    data-category={category.name.toLowerCase()}
    className={`
        flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium
        border transition-all duration-200

        ${selectedCategory === category.name
            ? "bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm"
            : "bg-gray-100 text-gray-600 border-gray-300 hover:bg-white hover:border-gray-400"}
    `}
>
    <FaIcon iconName={category.icon} className="text-base" />
    {category.name}
</button>

            ))}
        </div>
    )
}

export default CategoryTabs